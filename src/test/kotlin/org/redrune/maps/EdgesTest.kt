package org.redrune.maps

import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import kotlin.math.abs
import kotlin.random.Random

class EdgesTest {

    private val water: Short = 112

    private fun map(): GameMap {
        val map = GameMap("one", "One", 1, 2, Water(setOf(112)))
        val random = Random(4)
        val t = map.tiles
        for (x in 0..<t.width) for (y in 0..<t.length) {
            t.height[t.at(0, x, y)] = (20 + x / 8 + y / 16).toShort()
            t.underlay[t.at(0, x, y)] = (if (random.nextBoolean()) 49 else 50).toShort()
        }
        for (x in 0..<t.width) for (y in 10..15) { t.overlay[t.at(0, x, y)] = water; t.flags[t.at(0, x, y)] = 1 }
        for (x in 20..30) for (y in 60..70) t.underlay[t.at(0, x, y)] = 71 // under a house
        for (x in 0..<t.width) for (y in 40..43) t.overlay[t.at(0, x, y)] = 5
        map.add(Land.Placed(7, 1276, 10, 1, 0, 3, 4))
        map.add(Land.Placed(9, 1276, 10, 2, 1, 60, 100))
        map.npcs += Npc(1, 0, 5, 6, 2)
        map.npcs += Npc(2, 0, 5, 90, 2)
        map.links += Link(0, 1, 1, "one", 0, 5, 100)
        map.links += Link(0, 2, 90, "world", 0, 3222, 3218)
        map.lamps += Lamp(0, 10 * 128 + 5, 70 * 128 + 6, 100, 2, 960)
        map.start = intArrayOf(0, 5, 9)
        map.place = intArrayOf(90, 20)
        map.inGame = true
        map.changes = 12
        return map
    }

    @Test
    fun `everything stays where it is when a map grows`() {
        for (side in Side.entries) {
            val old = map()
            val new = old.resized(side, 1)
            val dx = if (side == Side.WEST) 64 else 0
            val dy = if (side == Side.SOUTH) 64 else 0
            assertEquals(if (side <= Side.EAST) 2 to 2 else 1 to 3, new.squaresX to new.squaresY)
            for (level in 0..3) for (x in 0..<old.tiles.width) for (y in 0..<old.tiles.length) {
                val a = old.tiles.at(level, x, y)
                val b = new.tiles.at(level, x + dx, y + dy)
                assertEquals(listOf(old.tiles.underlay[a], old.tiles.overlay[a], old.tiles.height[a], old.tiles.flags[a]), listOf(new.tiles.underlay[b], new.tiles.overlay[b], new.tiles.height[b], new.tiles.flags[b]))
            }
            assertEquals(Land.Placed(7, 1276, 10, 1, 0, 3 + dx, 4 + dy), new.get(7))
            assertEquals(Land.Placed(9, 1276, 10, 2, 1, 60 + dx, 100 + dy), new.get(9))
            assertEquals(old.npcs.map { it.copy(x = it.x + dx, y = it.y + dy) }, new.npcs)
            assertEquals(listOf(Link(0, 1 + dx, 1 + dy, "one", 0, 5 + dx, 100 + dy), Link(0, 2 + dx, 90 + dy, "world", 0, 3222, 3218)), new.links)
            assertEquals(listOf(Lamp(0, (10 + dx) * 128 + 5, (70 + dy) * 128 + 6, 100, 2, 960)), new.lamps)
            assertArrayEquals(intArrayOf(0, 5 + dx, 9 + dy), new.start)
            assertArrayEquals(intArrayOf(90 - dx / 64, 20 - dy / 64), new.place)
            assertTrue(new.inGame && new.changes == 13)
        }
    }

    @Test
    fun `the ground goes on without a seam`() {
        val old = map()
        val new = old.resized(Side.EAST, 1).tiles
        for (y in 0..<new.length) {
            // The corners that the tiles at the old edge end at are as high as they were
            assertEquals(new.height[new.at(0, 63, y)], new.height[new.at(0, 64, y)])
            for (x in 64..<new.width) {
                val tile = new.at(0, x, y)
                assertEquals(if (y in 10..15) water else 0, new.overlay[tile], "Rivers go on, paths do not")
                assertEquals(if (y in 10..15) 1 else 0, new.flags[tile].toInt())
                assertTrue(new.underlay[tile].toInt() in 49..50)
                assertTrue(abs(new.height[tile] - new.height[new.at(0, x - 1, y)]) <= 2)
                if (y in 10..15) assertEquals(new.height[new.at(0, 63, y)], new.height[tile])
            }
            assertTrue(y in 30..50 || y in 5..20 || new.underlay[new.at(0, 63, y)] == new.underlay[new.at(0, 64, y)])
        }
    }

    @Test
    fun `floors of houses and paths leave no stripes`() {
        val old = map()
        for (x in 40..63) for (y in 70..80) old.tiles.overlay[old.tiles.at(0, x, y)] = 5
        val new = old.resized(Side.EAST, 1, 3).tiles
        // Each row has both kinds of grass, as beside the house, and not only the one at the edge
        for (y in 70..80) assertEquals(setOf<Short>(49, 50), (64..127).map { new.underlay[new.at(0, it, y)] }.toSet())
    }

    @Test
    fun `new ground has patches of its own, as many as there were`() {
        val old = GameMap("one", "One", 1, 2, Water(setOf(112)))
        val t = old.tiles
        // Snow with patches of grass that also lie at each edge, about a quarter of it all, and dirt that is nowhere near the edge
        for (x in 0..<t.width) for (y in 0..<t.length) t.underlay[t.at(0, x, y)] = if (x % 21 <= 10 && y % 21 <= 10) 93 else 26
        for (x in 10..20) for (y in 90..100) t.underlay[t.at(0, x, y)] = 71
        for (side in Side.entries) {
            fun grown(seed: Int): List<List<Short>> = old.resized(side, 1, seed).tiles.let { new ->
                // By how far it is from the edge
                (0..63).map { far ->
                    when (side) {
                        Side.WEST -> (0..127).map { new.underlay[new.at(0, 63 - far, it)] }
                        Side.EAST -> (0..127).map { new.underlay[new.at(0, 64 + far, it)] }
                        Side.SOUTH -> (0..63).map { new.underlay[new.at(0, it, 63 - far)] }
                        Side.NORTH -> (0..63).map { new.underlay[new.at(0, it, 128 + far)] }
                    }
                }
            }
            val edge = when (side) {
                Side.WEST -> (0..127).map { t.underlay[t.at(0, 0, it)] }
                Side.EAST -> (0..127).map { t.underlay[t.at(0, 63, it)] }
                Side.SOUTH -> (0..63).map { t.underlay[t.at(0, it, 0)] }
                Side.NORTH -> (0..63).map { t.underlay[t.at(0, it, 127)] }
            }
            val one = grown(1)
            assertEquals(edge, one[0], "No seam")
            assertEquals(one, grown(1))
            val far = one.drop(16).flatten()
            assertTrue(far.zip(grown(2).drop(16).flatten()).count { (a, b) -> a != b } > far.size / 10, "Each time another")
            assertEquals(setOf<Short>(26, 93), one.flatten().toSet())
            assertTrue(far.count { it.toInt() == 93 } * 100 / far.size in 15..40, "$side")
        }
    }

    @Test
    fun `what grew and is taken off again is as before`() {
        for (side in Side.entries) {
            val old = map()
            val new = old.resized(side, 1).resized(side, -1)
            assertArrayEquals(old.tiles.height, new.tiles.height)
            assertArrayEquals(old.tiles.underlay, new.tiles.underlay)
            assertArrayEquals(old.tiles.overlay, new.tiles.overlay)
            assertEquals(old.placed.toSet(), new.placed.toSet())
            assertEquals(old.links, new.links)
            assertEquals(old.lamps, new.lamps)
            assertArrayEquals(old.start, new.start)
            assertArrayEquals(old.place, new.place)
        }
    }

    @Test
    fun `what stands on a square goes with it`() {
        val new = map().resized(Side.SOUTH, -1)
        assertEquals(listOf(Land.Placed(9, 1276, 10, 2, 1, 60, 36)), new.placed.toList())
        assertEquals(listOf(Npc(2, 0, 5, 26, 2)), new.npcs)
        // The way inside the map began on what is gone
        assertEquals(listOf(Link(0, 2, 26, "world", 0, 3222, 3218)), new.links)
        assertArrayEquals(intArrayOf(0, 5, 0), new.start)
    }

    @Test
    fun `a map is never too large or empty, and never leaves its part of the world`() {
        val map = map()
        assertThrows(IllegalArgumentException::class.java) { map.resized(Side.EAST, -1) }
        assertThrows(IllegalArgumentException::class.java) { map.resized(Side.EAST, 2) }
        val large = map.resized(Side.NORTH, 1).resized(Side.NORTH, 1)
        assertThrows(IllegalArgumentException::class.java) { large.resized(Side.SOUTH, 1) }
        map.place = intArrayOf(120, 20)
        assertNull(map.resized(Side.EAST, 1).place)
    }
}
