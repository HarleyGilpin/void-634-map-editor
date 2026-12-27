package org.redrune.maps

import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class FormatTest {

    @Test
    fun `the light of every square can be read`() {
        var own = 0
        for ((x, y) in Game.world.squares) {
            val rest = Game.world.read(x, y)?.rest ?: continue
            val sky = Sky.read(rest)
            assertTrue(sky.ambient in 0.0..10.0 && sky.sunY in -2000..2000) { "$x, $y: $sky" }
            if (sky != Sky()) own++
        }
        println("$own squares have a light of their own")
        assertTrue(own > 50)
        for (sky in listOf(Sky(), Sky(sunColour = 0x123456, sunX = 90, fogRange = 600, bloomStrength = 4 * 8 / 255.0))) assertEquals(sky.fogRange to sky.bloomStrength, Sky.read(sky.write()).let { it.fogRange to it.bloomStrength })
    }

    @Test
    fun `the lamps of the game stay the same when they are written again`() {
        val all = ArrayList<Lamp>()
        for ((x, y) in Game.world.squares) {
            val lamps = Rest.read(Game.world.read(x, y)?.rest ?: continue).lamps
            assertEquals(lamps, Rest.read(Sky().write() + Lamp.write(lamps)).lamps)
            all += lamps
        }
        assertTrue(all.size > 1000) { "Only ${all.size} lamps were read" }
        assertTrue(all.any { it.rows != null } && all.any { it.rows == null } && all.any { it.above } && all.any { it.flicker == Lamp.OWN })
    }

    private fun assertSame(a: Tiles, b: Tiles, what: String) {
        assertArrayEquals(a.underlay, b.underlay, what)
        assertArrayEquals(a.overlay, b.overlay, what)
        assertArrayEquals(a.form, b.form, what)
        assertArrayEquals(a.flags, b.flags, what)
        assertArrayEquals(a.height, b.height, what)
    }

    /** One in seven squares of the world, both games and all over it */
    @Test
    fun `squares of the game stay the same when they are written again`() {
        var objects = 0
        for ((x, y) in Game.world.squares.filterIndexed { i, _ -> i % 7 == 0 }) {
            val square = Game.world.read(x, y)!!
            val again = Format.readGround(Format.writeGround(square.tiles, 0, 0, square.rest)) { _, _ -> 0 }
            assertSame(square.tiles, again.tiles, "$x $y")
            assertArrayEquals(square.rest, again.rest)
            val order = compareBy<Spot>({ it.id }, { it.level }, { it.x }, { it.y }, { it.shape }, { it.rotation })
            assertEquals(square.objects.sortedWith(order), Format.readObjects(Format.writeObjects(square.objects)).sortedWith(order), "$x $y")
            objects += square.objects.size
        }
        check(objects > 100_000) { "Only $objects objects were read" }
    }

    @Test
    fun `floors of OSRS take two bytes`() {
        val tiles = Tiles(64, 64)
        tiles.underlay[5] = 1200
        tiles.overlay[tiles.at(3, 63, 63)] = 1500
        tiles.form[tiles.at(3, 63, 63)] = 47
        tiles.flags[7] = 1
        tiles.height[8] = 255
        val data = Format.writeGround(tiles, 0, 0, byteArrayOf(1, 2))
        assertEquals(-1, data[0].toInt())
        val again = Format.readGround(data) { _, _ -> 9 }
        assertSame(tiles, again.tiles, "wide")
        assertArrayEquals(byteArrayOf(1, 2), again.rest)
    }

    /** Only the client of RedRune can read floors of two bytes. Others would take the first byte for a floor, and everything after it would be wrong. */
    @Test
    fun `the ground under water takes one byte for a floor if that is enough`() {
        class Bed(val floor: Int) : Land.Bed {
            override fun underlay(x: Int, y: Int) = if (x == 3) floor else 0
            override fun overlay(x: Int, y: Int) = if (y == 5) 42 else 0
            override fun shape(x: Int, y: Int) = 4
            override fun rotation(x: Int, y: Int) = 2
            override fun depth(x: Int, y: Int) = (x + y) % 60 * Tiles.STEP
        }
        for ((floor, wide) in listOf(55 to false, 174 to false, 175 to true, 1200 to true)) {
            val data = Format.writeBed(Bed(floor), 0, 0)
            assertEquals(wide, data[0].toInt() == -1, "$floor")
            val again = Format.readBed(data)
            assertEquals(listOf(floor, 42, 18, 8), again.at(0, 3, 5).let { listOf(again.underlay[it].toInt(), again.overlay[it].toInt(), again.form[it].toInt(), again.height[it].toInt()) })
        }
    }

    @Test
    fun `an object can have any number`() {
        val spots = listOf(0, 1, 127, 128, 32766, 32767, 65536, 65535 + 60000, 200000).mapIndexed { i, id -> Spot(id, i, i % 4, i % 4, i * 7, 63 - i) }
        assertEquals(spots.sortedBy { it.id }, Format.readObjects(Format.writeObjects(spots)))
    }
}
