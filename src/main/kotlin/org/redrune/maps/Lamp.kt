package org.redrune.maps

import java.nio.ByteBuffer

/**
 * A light on a map. Its place is in steps of 1/128 of a tile, and its height is over the south west corner of its tile, in the same steps.
 *
 * @param reach how many tiles it reaches in each direction, besides its own
 * @param colour the colour in the palette of the client: 6 bits for the hue, 3 for how strong it is and 7 for how bright
 * @param flicker one of the ways to flicker that the client has, or 31 for [type]
 * @param phase where it begins with that, from 0 to 7
 * @param type one of the ways to flicker of the cache
 * @param below whether it lights what is on the levels below too
 * @param rows the tiles that it lights, for each row from the south: the first one times 256 and how many. Null for all in its reach.
 */
data class Lamp(
    val level: Int, val x: Int, val y: Int, val high: Int, val reach: Int, val colour: Int, val flicker: Int = 0, val phase: Int = 0,
    val type: Int = 0, val below: Boolean = false, val above: Boolean = false, val rows: List<Int>? = null,
) {

    fun check(width: Int, length: Int) = require(
        level in 0..3 && x in 0..<width * TILE && y in 0..<length * TILE && high in 0..0xffff && reach in 0..FARTHEST && colour in 0..0xffff && flicker in 0..OWN && phase in 0..7 && type in 0..0xffff &&
            (rows == null || rows.size == reach * 2 + 1 && rows.all { it in 0..0xffff })) { "This is no lamp: $this" }

    companion object {
        /** Steps in a tile */
        const val TILE = 128

        /** Those of the game reach up to 10 tiles, but for a few that light a whole square */
        const val FARTHEST = 24

        const val OWN = 31
        private const val MOST = 255

        /** All tiles in reach. The light fades by itself towards the corners. */
        private fun all(reach: Int) = List(reach * 2 + 1) { reach * 2 + 1 }

        /** Reads the lamps of a square, after the byte that says that they come. See EnvironmentLight of the client. */
        fun read(data: ByteBuffer): List<Lamp> {
            fun p1() = data.get().toInt() and 0xff
            fun p2() = data.short.toInt() and 0xffff
            return List(p1()) {
                val level = p1()
                val x = p2()
                val y = p2()
                val high = p2()
                val reach = p1()
                val rows = List(reach * 2 + 1) { p2() }
                val colour = p2()
                val how = p1()
                val type = if (how and OWN == OWN) p2() else 0
                Lamp(level and 7, x, y, high, reach, colour, how and OWN, how shr 5, type, level and 16 != 0, level and 8 != 0, rows.takeIf { it != all(reach) })
            }
        }

        /** What a square says about its lamps after its tiles */
        fun write(lamps: List<Lamp>): ByteArray {
            val out = Bytes()
            for (some in lamps.chunked(MOST)) {
                out.p1(1).p1(some.size)
                for (one in some) {
                    out.p1(one.level or (if (one.above) 8 else 0) or if (one.below) 16 else 0).p2(one.x).p2(one.y).p2(one.high).p1(one.reach)
                    (one.rows ?: all(one.reach)).forEach { out.p2(it) }
                    out.p2(one.colour).p1(one.flicker or (one.phase shl 5))
                    if (one.flicker == OWN) out.p2(one.type)
                }
            }
            return out.array()
        }
    }
}
