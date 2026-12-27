package org.redrune.maps

import org.redrune.osrs.Cache
import java.io.File
import java.nio.ByteBuffer
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock

/**
 * The world of the game, to look at and to copy from. Nothing can be changed here.
 *
 * @param keys a folder with a file for each square whose objects are locked, with the four numbers that open it
 * @param hill the height in steps that the client makes up for a tile of the world without one
 */
class World(private val cache: Cache, private val keys: File, private val hill: (Int, Int) -> Int) : Land {

    class Square(val tiles: Tiles, val rest: ByteArray, val objects: List<Spot>, val bed: Tiles?)

    private val lock = ReentrantLock()

    private val groups = cache.table(MAPS).groups.entries.associate { it.value.name to it.key }

    /** The squares looked at last */
    private val loaded = object : LinkedHashMap<Int, Square?>(64, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<Int, Square?>) = size > 200
    }

    fun exists(x: Int, y: Int) = Format.hash("m${x}_$y") in groups

    val squares: List<Pair<Int, Int>> by lazy { (0..199).flatMap { x -> (0..255).map { y -> x to y } }.filter { (x, y) -> exists(x, y) } }

    fun square(x: Int, y: Int): Square? = lock.withLock {
        val id = x shl 8 or y
        if (id in loaded) return loaded[id]
        read(x, y).also { loaded[id] = it }
    }

    /** Only the tiles of a square */
    fun ground(x: Int, y: Int): Tiles? = lock.withLock { groups[Format.hash("m${x}_$y")]?.let { cache.group(MAPS, it) } }?.let { data -> Format.readGround(data) { i, j -> hill(x * 64 + i, y * 64 + j) }.tiles }

    /** Reads a square without keeping it */
    fun read(x: Int, y: Int): Square? = lock.withLock {
        fun data(kind: String) = groups[Format.hash("$kind${x}_$y")]?.let { cache.group(MAPS, it) }
        val ground = data("m")?.let { data -> Format.readGround(data) { i, j -> hill(x * 64 + i, y * 64 + j) } } ?: return null
        val bed = data("um")?.let { try { Format.readBed(it) } catch (_: java.nio.BufferUnderflowException) { null } }
        Square(ground.tiles, ground.rest, objects(x, y), bed)
    }

    /** The objects of some squares are locked, and nobody has the key to a few of them. Those are empty here. */
    private fun objects(x: Int, y: Int): List<Spot> = opened(x, y).orEmpty()

    /** Whether most of the squares are locked, and the keys are not there */
    fun isLocked(): Boolean = lock.withLock {
        val some = squares.filter { (x, y) -> Format.hash("l${x}_$y") in groups }.let { all -> all.filterIndexed { i, _ -> i % (all.size / SOME + 1) == 0 } }
        some.count { (x, y) -> opened(x, y) == null } * 2 > some.size
    }

    /** @return null if there are objects that cannot be read */
    private fun opened(x: Int, y: Int): List<Spot>? {
        val group = groups[Format.hash("l${x}_$y")] ?: return emptyList()
        val file = File(keys, "${x shl 8 or y}.txt")
        val raw = cache.raw(MAPS, group) ?: return emptyList()
        val key = if (file.exists()) file.readLines().filter { it.isNotBlank() }.mapNotNull { it.trim().toIntOrNull() }.toIntArray() else null
        // Some caches have no locks, and then the key would only spoil what is there
        val ways = listOfNotNull(if (key == null || key.size != 4 || key.all { it == 0 }) null else ({ unlock(raw, key) }), { raw })
        return ways.firstNotNullOfOrNull { way -> try { Format.readObjects(Cache.unpack(way())) } catch (_: Exception) { null } }
    }

    /** XTEA, as the client does it */
    private fun unlock(container: ByteArray, key: IntArray): ByteArray {
        val data = ByteBuffer.wrap(container.clone())
        val end = data.getInt(1) + if (data.get(0).toInt() == 0) 5 else 9
        for (at in 5..end - 8 step 8) {
            var a = data.getInt(at)
            var b = data.getInt(at + 4)
            var sum = -0x3910c8e0
            repeat(32) {
                b -= ((a shl 4) xor (a ushr 5)) + a xor sum + key[sum ushr 11 and 3]
                sum += 0x61c88647
                a -= ((b shl 4) xor (b ushr 5)) + b xor sum + key[sum and 3]
            }
            data.putInt(at, a).putInt(at + 4, b)
        }
        return data.array()
    }

    private fun at(x: Int, y: Int) = if (x < 0 || y < 0) null else square(x shr 6, y shr 6)

    private inline fun tile(x: Int, y: Int, get: (Tiles, Int, Int) -> Int) = at(x, y)?.let { get(it.tiles, x and 63, y and 63) } ?: 0

    override fun worldX() = 0
    override fun worldY() = 0
    override fun underlay(level: Int, x: Int, y: Int) = tile(x, y) { t, i, j -> t.underlay[t.at(level, i, j)].toInt() and 0xffff }
    override fun overlay(level: Int, x: Int, y: Int) = tile(x, y) { t, i, j -> t.overlay[t.at(level, i, j)].toInt() and 0xffff }
    override fun shape(level: Int, x: Int, y: Int) = tile(x, y) { t, i, j -> t.form[t.at(level, i, j)].toInt() shr 2 }
    override fun rotation(level: Int, x: Int, y: Int) = tile(x, y) { t, i, j -> t.form[t.at(level, i, j)].toInt() and 3 }
    override fun flags(level: Int, x: Int, y: Int) = tile(x, y) { t, i, j -> t.flags[t.at(level, i, j)].toInt() }

    override fun sun(x: Int, y: Int): IntArray = Sky.read(square(x / Format.SIZE, y / Format.SIZE)?.rest ?: ByteArray(0)).let { intArrayOf(it.sunX, it.sunY, it.sunZ) }

    /** Where there is no square, the client goes on with the edge of the one beside it for one tile */
    override fun height(level: Int, x: Int, y: Int): Int {
        for ((i, j) in listOf(x to y, x - 1 to y, x to y - 1, x - 1 to y - 1)) {
            if (i != x && x and 63 != 0 || j != y && y and 63 != 0) continue
            at(i, j)?.let { return it.tiles.sum(level, i and 63, j and 63) }
        }
        return -level * Tiles.STOREY * Tiles.STEP
    }

    override fun objects(fromX: Int, fromY: Int, toX: Int, toY: Int): List<Land.Placed> {
        val found = ArrayList<Land.Placed>()
        for (squareX in (fromX shr 6)..(toX shr 6)) for (squareY in (fromY shr 6)..(toY shr 6)) {
            val square = (if (squareX < 0 || squareY < 0) null else square(squareX, squareY)) ?: continue
            square.objects.forEachIndexed { i, one ->
                val x = squareX * 64 + one.x
                val y = squareY * 64 + one.y
                if (x in fromX..toX && y in fromY..toY) found += Land.Placed(number(squareX, squareY, i), one.id, one.shape, one.rotation, one.level, x, y)
            }
        }
        return found
    }

    override fun bed(fromX: Int, fromY: Int, toX: Int, toY: Int): Land.Bed? {
        val any = ((fromX shr 6)..(toX shr 6)).any { x -> ((fromY shr 6)..(toY shr 6)).any { y -> x >= 0 && y >= 0 && square(x, y)?.bed != null } }
        return if (any) Bed() else null
    }

    private inner class Bed : Land.Bed {
        private inline fun get(x: Int, y: Int, get: (Tiles, Int) -> Int) = at(x, y)?.bed?.let { get(it, it.at(0, x and 63, y and 63)) } ?: 0
        override fun underlay(x: Int, y: Int) = get(x, y) { t, i -> t.underlay[i].toInt() and 0xffff }
        override fun overlay(x: Int, y: Int) = get(x, y) { t, i -> t.overlay[i].toInt() and 0xffff }
        override fun shape(x: Int, y: Int) = get(x, y) { t, i -> t.form[i].toInt() shr 2 }
        override fun rotation(x: Int, y: Int) = get(x, y) { t, i -> t.form[i].toInt() and 3 }
        override fun depth(x: Int, y: Int) = get(x, y) { t, i -> t.height[i] * Tiles.STEP }
    }

    companion object {
        /** The index of the cache with the maps */
        const val MAPS = 5

        /** So many squares are enough to know whether the maps are locked */
        private const val SOME = 40

        /** A number for an object that is its own in the whole world */
        fun number(squareX: Int, squareY: Int, index: Int) = (squareX shl 8 or squareY shl 16) or index
    }
}
