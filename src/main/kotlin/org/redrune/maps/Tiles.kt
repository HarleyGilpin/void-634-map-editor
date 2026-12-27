package org.redrune.maps

import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer

/**
 * The ground of a piece of world on all four levels. The number of a tile is its level times the size of a level, and x times the
 * length, and y.
 */
class Tiles(val width: Int, val length: Int) {

    val area = width * length

    /** The floors as the game has them: their id and one more, or 0 */
    val underlay = ShortArray(LEVELS * area)
    val overlay = ShortArray(LEVELS * area)

    /** The shape of the overlay times 4, and how often it is turned */
    val form = ByteArray(LEVELS * area)
    val flags = ByteArray(LEVELS * area)

    /** The height of the south west corner in steps of 1/16 of a tile, counted from the level below */
    val height = ShortArray(LEVELS * area) { if (it < area) 0 else STOREY }

    fun at(level: Int, x: Int, y: Int) = level * area + x * length + y

    fun has(x: Int, y: Int) = x in 0..<width && y in 0..<length

    /** The height in the units of the client. Higher is less. */
    fun sum(level: Int, x: Int, y: Int): Int {
        var steps = 0
        for (one in 0..level) steps += height[at(one, x, y)]
        return -steps * STEP
    }

    /** Copies a piece of another ground */
    fun copy(from: Tiles, fromX: Int, fromY: Int, toX: Int, toY: Int, width: Int, length: Int) {
        for (level in 0..<LEVELS) for (x in 0..<width) for (y in 0..<length) {
            val a = from.at(level, fromX + x, fromY + y)
            val b = at(level, toX + x, toY + y)
            underlay[b] = from.underlay[a]
            overlay[b] = from.overlay[a]
            form[b] = from.form[a]
            flags[b] = from.flags[a]
            height[b] = from.height[a]
        }
    }

    companion object {
        const val LEVELS = 4

        /** How high a level is above the one below if a map does not say it, in steps */
        const val STOREY: Short = 30

        /** A step in the units of the client */
        const val STEP = 32
    }
}

/** An object on a square. */
data class Spot(val id: Int, val shape: Int, val rotation: Int, val level: Int, val x: Int, val y: Int)

/** Reads and writes squares of 64 by 64 tiles the way the 667 cache has them */
object Format {

    const val SIZE = 64

    /** The first byte of a square whose floors take two bytes. The original squares never start with it. See Terrain of the client. */
    private const val WIDE = 255

    private const val END = 0
    private const val HEIGHT = 1
    private const val OVERLAY = 2
    private const val FLAGS = 49
    private const val UNDERLAY = 81

    /** What a square says after its tiles, such as its light, or an empty array */
    class Ground(val tiles: Tiles, val rest: ByteArray)

    /** @param hill the height in steps of a tile on the lowest level that has none, by its place in the square */
    fun readGround(data: ByteArray, hill: (Int, Int) -> Int): Ground {
        val input = ByteBuffer.wrap(data)
        val tiles = Tiles(SIZE, SIZE)
        fun u8() = input.get().toInt() and 0xff
        val wide = data.isNotEmpty() && input.get(0).toInt() and 0xff == WIDE
        if (wide) input.get()
        fun code() = if (wide) input.short.toInt() and 0xffff else u8()
        for (tile in 0..<Tiles.LEVELS * tiles.area) {
            while (true) {
                val code = code()
                if (code == END) {
                    if (tile < tiles.area) tiles.height[tile] = hill(tile / SIZE, tile % SIZE).toShort()
                    break
                }
                if (code == HEIGHT) {
                    tiles.height[tile] = u8().let { if (it == 1) 0 else it }.toShort()
                    break
                }
                when {
                    code <= FLAGS -> { tiles.overlay[tile] = code().toShort(); tiles.form[tile] = (code - OVERLAY).toByte() }
                    code <= UNDERLAY -> tiles.flags[tile] = (code - FLAGS).toByte()
                    else -> tiles.underlay[tile] = (code - UNDERLAY).toShort()
                }
            }
        }
        return Ground(tiles, ByteArray(input.remaining()).also(input::get))
    }

    private fun square(tiles: Tiles, fromX: Int, fromY: Int) = (0..<Tiles.LEVELS).flatMap { level -> (0..<SIZE).flatMap { x -> (0..<SIZE).map { y -> tiles.at(level, fromX + x, fromY + y) } } }

    /** Whether the floors of a square take two bytes each */
    fun isWide(tiles: Tiles, fromX: Int, fromY: Int) = square(tiles, fromX, fromY).any { tiles.underlay[it].toInt() and 0xffff > 255 - UNDERLAY || tiles.overlay[it].toInt() and 0xffff > 255 }

    /** Writes a square out of a larger piece, with [rest] after its tiles */
    fun writeGround(tiles: Tiles, fromX: Int, fromY: Int, rest: ByteArray): ByteArray {
        val all = square(tiles, fromX, fromY)
        val wide = isWide(tiles, fromX, fromY)
        val out = Bytes()
        if (wide) out.p1(WIDE)
        fun code(value: Int) { if (wide) out.p2(value) else out.p1(value) }
        for (tile in all) {
            if (tiles.overlay[tile].toInt() != 0) { code(OVERLAY + tiles.form[tile]); code(tiles.overlay[tile].toInt() and 0xffff) }
            if (tiles.flags[tile].toInt() != 0) code(FLAGS + tiles.flags[tile])
            if (tiles.underlay[tile].toInt() != 0) code(UNDERLAY + (tiles.underlay[tile].toInt() and 0xffff))
            val height = tiles.height[tile].toInt()
            if (tile >= tiles.area && height == Tiles.STOREY.toInt()) code(END) else { code(HEIGHT); out.p1(if (height == 0) 1 else height) }
        }
        return out.raw(rest).array()
    }

    /** The ground under the water of a square. It has one level, and counts its heights down from the ground. */
    fun writeBed(bed: Land.Bed, fromX: Int, fromY: Int): ByteArray {
        // Only the client of RedRune knows floors of two bytes, so they are only there when it takes them
        val wide = (fromX..<fromX + SIZE).any { x -> (fromY..<fromY + SIZE).any { y -> bed.underlay(x, y) > 255 - UNDERLAY || bed.overlay(x, y) > 255 } }
        val out = Bytes()
        if (wide) out.p1(WIDE)
        fun code(value: Int) { if (wide) out.p2(value) else out.p1(value) }
        for (x in fromX..<fromX + SIZE) for (y in fromY..<fromY + SIZE) {
            if (bed.overlay(x, y) != 0) { code(OVERLAY + bed.shape(x, y) * 4 + bed.rotation(x, y)); code(bed.overlay(x, y)) }
            if (bed.underlay(x, y) != 0) code(UNDERLAY + bed.underlay(x, y))
            code(HEIGHT)
            out.p1(bed.depth(x, y) / Tiles.STEP)
        }
        return out.array()
    }

    fun readBed(data: ByteArray): Tiles {
        val input = ByteBuffer.wrap(data)
        val wide = data.isNotEmpty() && data[0].toInt() and 0xff == WIDE
        if (wide) input.get()
        fun code() = if (wide) input.short.toInt() and 0xffff else input.get().toInt() and 0xff
        val tiles = Tiles(SIZE, SIZE)
        for (tile in 0..<tiles.area) while (true) {
            val code = code()
            if (code == END) break
            if (code == HEIGHT) { tiles.height[tile] = (input.get().toInt() and 0xff).toShort(); break }
            if (code <= FLAGS) { tiles.overlay[tile] = code().toShort(); tiles.form[tile] = (code - OVERLAY).toByte() }
            else if (code > UNDERLAY) tiles.underlay[tile] = (code - UNDERLAY).toShort()
        }
        return tiles
    }

    fun readObjects(data: ByteArray): List<Spot> {
        val input = ByteBuffer.wrap(data)
        fun smart() = if (input.get(input.position()) < 0) (input.short.toInt() and 0xffff) - 32768 else input.get().toInt()
        val spots = ArrayList<Spot>()
        var id = -1
        while (true) {
            // A step that is too large for one number is made of several
            var step = 0
            var more = smart()
            while (more == 32767) { step += more; more = smart() }
            step += more
            if (step == 0) return spots
            id += step
            var spot = 0
            while (true) {
                val move = smart()
                if (move == 0) break
                spot += move - 1
                val how = input.get().toInt() and 0xff
                spots += Spot(id, how shr 2, how and 3, spot shr 12, spot shr 6 and 63, spot and 63)
            }
        }
    }

    fun writeObjects(spots: List<Spot>): ByteArray {
        val out = Bytes()
        fun smart(value: Int) { if (value < 128) out.p1(value) else out.p2(value + 32768) }
        var last = -1
        for ((id, same) in spots.groupBy { it.id }.toSortedMap()) {
            var step = id - last
            while (step >= 32767) { smart(32767); step -= 32767 }
            smart(step)
            last = id
            var before = 0
            for ((spot, one) in same.map { (it.level shl 12 or (it.x shl 6) or it.y) to it }.sortedBy { it.first }) {
                smart(spot - before + 1)
                out.p1(one.shape shl 2 or one.rotation)
                before = spot
            }
            smart(0)
        }
        smart(0)
        return out.array()
    }

    fun hash(name: String) = name.fold(0) { hash, char -> hash * 31 + char.code }
}

/** Numbers with the highest byte first, as the cache has them */
class Bytes {

    private val bytes = ByteArrayOutputStream()

    fun p1(value: Int) = apply { check(value in -128..255) { "$value does not fit a byte" }; bytes.write(value) }
    fun p2(value: Int) = apply { check(value in -32768..65535) { "$value does not fit two bytes" }; bytes.write(value shr 8); bytes.write(value) }
    fun p4(value: Int) = apply { for (shift in 24 downTo 0 step 8) bytes.write(value shr shift) }
    fun raw(value: ByteArray) = apply { bytes.write(value) }
    fun array(): ByteArray = bytes.toByteArray()
}
