package org.redrune.maps

import java.io.ByteArrayOutputStream

/**
 * A map of the world map window, tile by tile as the client reads it (WorldMap.decodeArea and decodeTile). Where the objects have longer numbers in a cache,
 * see [Settings], they have them here as well, and the client only knows two bytes.
 */
object AreaFile {

    private const val SQUARE = 64 * 64
    private const val PART = 8 * 8

    /** @return the same with two bytes for the number of each object, or null if it is not stored that way */
    fun read(data: ByteArray, long: Boolean): ByteArray? = try { Reader(data, long).all() } catch (_: IndexOutOfBoundsException) { null }

    /** @return whether the maps of a cache have longer numbers. Only the right way comes out at the end of each of them. */
    fun isLong(areas: Sequence<ByteArray>): Boolean {
        var long = 0
        var short = 0
        for (area in areas) {
            if (read(area, true) != null) long++
            if (read(area, false) != null) short++
        }
        return long > short
    }

    private class Reader(private val data: ByteArray, private val long: Boolean) {
        private val out = ByteArrayOutputStream(data.size)
        private var at = 0

        private fun next() = data[at++].toInt() and 0xff

        private fun byte() = next().also(out::write)

        private fun objects() {
            val fit = ArrayList<IntArray>()
            repeat(next()) {
                val first = next()
                val id = if (!long || first < 128) first shl 8 or next() else first and 127 shl 24 or (next() shl 16) or (next() shl 8) or next()
                val shape = next()
                // The client knows no object with a higher number, here and on the maps themselves
                if (id <= 0xffff) fit += intArrayOf(id shr 8, id, shape)
            }
            out.write(fit.size)
            fit.forEach { one -> one.forEach(out::write) }
        }

        private fun tile() {
            val kind = byte()
            if (kind and 1 == 0) {
                val id = kind shr 2 and 63
                if (id == 62) return
                if (id == 63) byte()
                if (kind and 2 != 0) byte()
                return
            }
            repeat((kind shr 1 and 3) + 1) {
                byte()
                if (kind and 8 != 0) repeat(2) { byte() }
                if (kind and 16 != 0) objects()
            }
        }

        fun all(): ByteArray? {
            repeat(2) { repeat(byte()) { byte() } }
            while (at < data.size) {
                val part = byte()
                if (part > 1) return null
                repeat(2) { byte() }
                if (part == 1 && (byte() > 7) or (byte() > 7)) return null
                repeat(if (part == 1) PART else SQUARE) { tile() }
            }
            return out.toByteArray()
        }
    }
}
