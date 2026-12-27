package org.redrune.maps

import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.DataOutputStream
import java.io.IOException
import java.nio.BufferUnderflowException
import java.nio.ByteBuffer
import java.util.zip.GZIPInputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream

/**
 * Maps that other editors save, such as RSPSi: one file with the ground and one with the objects of a square, as they are or packed as .gz, or
 * a .pack with all squares of a map. Several can be in a .zip together. They have the numbers of floors and objects of the cache they were made with.
 */
object MapFiles {

    class Given(val name: String, val data: ByteArray)

    /** @param hills whether some of the land has no height in the file. The game makes that up from the place in the world, which the file may not say. */
    class Found(val name: String, val squaresX: Int, val squaresY: Int, val squares: List<Square>, val hills: Boolean)

    /** @param x counted from the south west corner of the map */
    class Square(val x: Int, val y: Int, val ground: Format.Ground, val objects: List<Spot>)

    private val PLACED = Regex("([ml])(\\d{1,3})_(\\d{1,3})")

    /** @param hill the height that the game gives to a tile of the world without one */
    fun open(files: List<Given>, hill: (Int, Int) -> Int): Found {
        require(files.isNotEmpty()) { "Choose a file first" }
        val plain = files.flatMap(::inside).map { Given(it.name.substringAfterLast('/').substringAfterLast('\\'), unpack(it)) }
        require(plain.isNotEmpty()) { "There is nothing in ${files[0].name}" }
        val name = files.singleOrNull()?.takeIf { it.name.endsWith(".zip", true) }?.name?.let(::base)?.removeSuffix("-files")
        val packs = plain.filter { it.name.endsWith(".pack", true) }
        if (packs.isNotEmpty()) {
            require(plain.size == 1) { "Open one .pack file at a time" }
            return pack(plain[0])
        }
        val placed = plain.associateBy { PLACED.matchEntire(base(it.name).lowercase()) }
        if (null !in placed && placed.size == plain.size) {
            val squares = placed.entries.groupBy({ (match, _) -> match!!.groupValues[2].toInt() to match.groupValues[3].toInt() }, { (match, file) -> match!!.groupValues[1] to file })
            val parts = squares.map { (at, pair) ->
                val ground = pair.firstOrNull { it.first == "m" }?.second ?: throw IllegalArgumentException("The ground of ${at.first}, ${at.second} is missing: m${at.first}_${at.second}")
                val objects = pair.firstOrNull { it.first == "l" }?.second
                Part(at.first, at.second, ground.data, objects?.data)
            }
            return whole(name ?: base(plain[0].name), parts, true, hill)
        }
        require(plain.size <= 2) { "Choose the file with the ground and the one with the objects of one map" }
        // They can be chosen in any order, and only one of them is a ground
        val grounds = plain.filter { ground(it.data) { _, _ -> 0 } != null }
        require(grounds.isNotEmpty()) { if (plain.size == 1 && objects(plain[0].data) != null) "${plain[0].name} has only objects. Choose the file with the ground too" else "There is no ground of a map in ${plain.joinToString(" or ") { it.name }}" }
        val ground = grounds.singleOrNull() ?: grounds.singleOrNull { one -> plain.all { it === one || objects(it.data) != null } } ?: throw IllegalArgumentException("Both files are the ground of a map. The objects are in another one")
        return whole(base(ground.name), listOf(Part(0, 0, ground.data, plain.firstOrNull { it !== ground }?.data)), false, hill)
    }

    /** The files in a .zip, or the file itself */
    private fun inside(file: Given): List<Given> {
        if (!file.name.endsWith(".zip", true)) return listOf(file)
        val found = ArrayList<Given>()
        try {
            var left = LARGEST
            ZipInputStream(ByteArrayInputStream(file.data)).use { zip ->
                while (true) {
                    val entry = zip.nextEntry ?: break
                    if (entry.isDirectory) continue
                    val data = zip.readNBytes(left + 1)
                    left -= data.size
                    require(left >= 0) { "The file is too large" }
                    found += Given(entry.name, data)
                }
            }
        } catch (_: IOException) { throw IllegalArgumentException("${file.name} is damaged") }
        return found
    }

    /** Whether some floors have numbers that take two bytes. Only this editor and the client of this server can read those. */
    fun hasHighFloors(map: GameMap) = (0..<map.squaresX).any { x -> (0..<map.squaresY).any { y -> Format.isWide(map.tiles, x * Format.SIZE, y * Format.SIZE) } }

    /** All squares in one file, as MultiMapEncoder of RSPSi writes them. The numbers in the cache are counted from 0, as it does for a new map. */
    fun pack(map: GameMap): ByteArray = ByteArrayOutputStream().also { bytes ->
        val out = DataOutputStream(bytes)
        out.writeInt(map.squaresX * map.squaresY)
        var number = 0
        for (x in 0..<map.squaresX) for (y in 0..<map.squaresY) {
            val (ground, objects) = map.square(x, y)
            out.writeInt(number + 1)
            out.writeInt(number)
            number += 2
            out.writeInt(x)
            out.writeInt(y)
            for (data in listOf(objects, ground)) { out.writeInt(data.size); out.write(data) }
        }
    }.toByteArray()

    /** The ground and the objects of each square as the game has them, with the names that they have there if the map is in it */
    fun separate(map: GameMap): ByteArray = ByteArrayOutputStream().also { bytes ->
        val (left, bottom) = map.place?.takeIf { map.inGame }?.toList() ?: listOf(0, 0)
        ZipOutputStream(bytes).use { zip ->
            for (x in 0..<map.squaresX) for (y in 0..<map.squaresY) {
                val (ground, objects) = map.square(x, y)
                for ((kind, data) in listOf("m" to ground, "l" to objects)) { zip.putNextEntry(ZipEntry("$kind${left + x}_${bottom + y}.dat")); zip.write(data); zip.closeEntry() }
            }
        }
    }.toByteArray()

    private class Part(val x: Int, val y: Int, val ground: ByteArray, val objects: ByteArray?)

    /** See MultiMapEncoder of RSPSi: the number of squares, and for each its two numbers in the cache, its place, its objects and its ground */
    private fun pack(file: Given): Found {
        val parts = try {
            val input = ByteBuffer.wrap(file.data)
            fun bytes(): ByteArray { val size = input.int; require(size in 0..input.remaining()); return ByteArray(size).also(input::get) }
            val count = input.int
            require(count in 1..256)
            // Squares that RSPSi had not loaded are counted, but are not in the file
            val parts = ArrayList<Part>()
            while (parts.size < count && input.hasRemaining()) {
                input.long
                val x = input.int
                val y = input.int
                val objects = bytes()
                parts += Part(x, y, bytes(), objects)
            }
            require(parts.isNotEmpty() && !input.hasRemaining())
            parts
        } catch (e: Exception) {
            if (e is BufferUnderflowException || e is IllegalArgumentException) throw IllegalArgumentException("${file.name} is not a .pack file of a map editor")
            throw e
        }
        return whole(base(file.name), parts, false) { _, _ -> 0 }
    }

    /** @param known whether the places of the squares are the ones in the world */
    private fun whole(name: String, parts: List<Part>, known: Boolean, hill: (Int, Int) -> Int): Found {
        val left = parts.minOf { it.x }
        val bottom = parts.minOf { it.y }
        val width = parts.maxOf { it.x } - left + 1
        val length = parts.maxOf { it.y } - bottom + 1
        require(width <= GameMap.LARGEST && length <= GameMap.LARGEST) { "This is $width by $length squares. A map can have up to ${GameMap.LARGEST} by ${GameMap.LARGEST}" }
        require(parts.distinctBy { it.x to it.y }.size == parts.size) { "Two squares are at the same place" }
        var hills = false
        val squares = parts.map { part ->
            val ground = ground(part.ground) { x, y -> if (known) hill(part.x * Format.SIZE + x, part.y * Format.SIZE + y) else NONE } ?: throw IllegalArgumentException("The ground cannot be read")
            for (tile in 0..<ground.tiles.area) if (ground.tiles.height[tile].toInt() == NONE) { ground.tiles.height[tile] = 0; hills = true }
            Square(part.x - left, part.y - bottom, ground, part.objects?.let { objects(it) ?: throw IllegalArgumentException("The objects cannot be read. Straight out of a cache they are locked with a key: open that cache with \"Load another cache\" and copy the place") }.orEmpty())
        }
        return Found(name, width, length, squares, hills)
    }

    /** Null if it is none. What comes after the tiles is the light of 667, and other games have nothing there. */
    private fun ground(data: ByteArray, hill: (Int, Int) -> Int): Format.Ground? {
        val ground = read { Format.readGround(data, hill) }
        if (ground?.rest?.isEmpty() == true) return ground
        // A square of this server with such numbers says so with its first byte
        if (data.isNotEmpty() && data[0].toInt() == -1) return ground
        // Newer caches of OSRS write each number in two bytes, without saying so. It is one of those if nothing is left over that way
        return read { Format.readGround(byteArrayOf(-1) + data, hill) }?.takeIf { it.rest.isEmpty() } ?: ground?.takeIf { read { Rest.read(it.rest) } != null }
    }

    private fun objects(data: ByteArray) = read { Format.readObjects(data) }?.takeIf { all -> all.all { it.level in 0..3 && it.shape in 0..22 } }

    private fun <T> read(task: () -> T): T? = try { task() } catch (_: RuntimeException) { null }

    private fun unpack(file: Given): ByteArray {
        val data = file.data
        if (data.size < 2 || data[0] != 0x1f.toByte() || data[1] != 0x8b.toByte()) return data
        val plain = try { GZIPInputStream(ByteArrayInputStream(data)).use { it.readNBytes(LARGEST + 1) } } catch (_: IOException) { throw IllegalArgumentException("${file.name} is damaged") }
        require(plain.size <= LARGEST) { "The file is too large" }
        return plain
    }

    private fun base(name: String) = name.replace(Regex("(\\.(dat|gz|pack|zip))+$", RegexOption.IGNORE_CASE), "").ifBlank { "My map" }

    /** A tile whose height nobody knows */
    private const val NONE = -1

    private const val LARGEST = 64 shl 20
}
