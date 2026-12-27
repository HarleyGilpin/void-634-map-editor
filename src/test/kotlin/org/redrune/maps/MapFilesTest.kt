package org.redrune.maps

import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.io.ByteArrayOutputStream
import java.io.DataOutputStream
import java.util.zip.GZIPOutputStream

class MapFilesTest {

    private val flat = { _: Int, _: Int -> 0 }

    private class Raw(val ground: ByteArray, val objects: ByteArray)

    private fun raw(x: Int, y: Int) = Game.world.read(x, y)!!.let { Raw(Format.writeGround(it.tiles, 0, 0, it.rest), Format.writeObjects(it.objects)) }

    private fun open(vararg files: Pair<String, ByteArray>, hill: (Int, Int) -> Int = flat) = MapFiles.open(files.map { MapFiles.Given(it.first, it.second) }, hill)

    private fun gzip(data: ByteArray) = ByteArrayOutputStream().also { out -> GZIPOutputStream(out).use { it.write(data) } }.toByteArray()

    /** As MultiMapEncoder of RSPSi writes it */
    private fun pack(count: Int, squares: Map<Pair<Int, Int>, Raw>) = ByteArrayOutputStream().also { bytes ->
        val out = DataOutputStream(bytes)
        out.writeInt(count)
        for ((at, raw) in squares) {
            out.writeInt(7); out.writeInt(8)
            out.writeInt(at.first); out.writeInt(at.second)
            out.writeInt(raw.objects.size); out.write(raw.objects)
            out.writeInt(raw.ground.size); out.write(raw.ground)
        }
    }.toByteArray()

    private fun assertSame(square: MapFiles.Square, x: Int, y: Int) {
        val real = Game.world.read(x, y)!!
        val tiles = square.ground.tiles
        assertArrayEquals(real.tiles.underlay, tiles.underlay)
        assertArrayEquals(real.tiles.overlay, tiles.overlay)
        assertArrayEquals(real.tiles.form, tiles.form)
        assertArrayEquals(real.tiles.flags, tiles.flags)
        assertArrayEquals(real.tiles.height, tiles.height)
        assertEquals(real.objects.toSet(), square.objects.toSet())
    }

    @Test
    fun `a map of two files is opened in any order, also when they are packed`() {
        val lumbridge = raw(50, 50)
        for (files in listOf(listOf("a.dat" to lumbridge.ground, "b.dat" to lumbridge.objects), listOf("1.gz" to gzip(lumbridge.objects), "0.gz" to gzip(lumbridge.ground)))) {
            val found = open(*files.toTypedArray())
            assertEquals(1 to 1, found.squaresX to found.squaresY)
            assertSame(found.squares.single(), 50, 50)
            assertFalse(found.hills)
        }
        assertTrue(open("a.dat" to lumbridge.ground).squares.single().objects.isEmpty())
        assertTrue("only objects" in assertThrows(IllegalArgumentException::class.java) { open("b.dat" to lumbridge.objects) }.message!!)
        assertTrue("Both" in assertThrows(IllegalArgumentException::class.java) { open("a.dat" to lumbridge.ground, "b.dat" to raw(50, 51).ground) }.message!!)
        assertThrows(IllegalArgumentException::class.java) { open("picture.dat" to ByteArray(300) { (it * 7).toByte() }) }
        assertThrows(IllegalArgumentException::class.java) { open("empty.dat" to ByteArray(0)) }
        assertThrows(IllegalArgumentException::class.java) { open("cut.gz" to gzip(lumbridge.ground).copyOf(100)) }
    }

    @Test
    fun `squares with their places in the names come together`() {
        val found = open("m50_50.dat" to raw(50, 50).ground, "l50_50.dat" to raw(50, 50).objects, "m51_50.dat" to raw(51, 50).ground, "l51_50.dat" to raw(51, 50).objects)
        assertEquals(2 to 1, found.squaresX to found.squaresY)
        assertSame(found.squares.single { it.x == 0 }, 50, 50)
        assertSame(found.squares.single { it.x == 1 }, 51, 50)
        assertThrows(IllegalArgumentException::class.java) { open("l50_50.dat" to raw(50, 50).objects, "m51_50.dat" to raw(51, 50).ground) }
        assertThrows(IllegalArgumentException::class.java) { open("m10_50.dat" to raw(50, 50).ground, "m50_50.dat" to raw(50, 50).ground) }
    }

    @Test
    fun `a pack of RSPSi has all its squares, and those that it did not load are no matter`() {
        val squares = mapOf((3 to 1) to raw(50, 50), (4 to 1) to raw(51, 50), (3 to 2) to raw(50, 51))
        for (count in listOf(3, 9)) {
            val found = open("town.pack" to pack(count, squares))
            assertEquals("town", found.name)
            assertEquals(2 to 2, found.squaresX to found.squaresY)
            assertSame(found.squares.single { it.x == 0 && it.y == 0 }, 50, 50)
            assertSame(found.squares.single { it.x == 1 && it.y == 0 }, 51, 50)
            assertSame(found.squares.single { it.x == 0 && it.y == 1 }, 50, 51)
        }
        val whole = pack(3, squares)
        for (broken in listOf(whole.copyOf(whole.size - 1), whole + 1, ByteArray(0), ByteArray(40) { -1 })) assertThrows(IllegalArgumentException::class.java) { open("town.pack" to broken) }
        assertThrows(IllegalArgumentException::class.java) { open("wide.pack" to pack(2, mapOf((0 to 0) to raw(50, 50), (9 to 0) to raw(51, 50)))) }
    }

    @Test
    fun `what is saved for other editors can be opened again`() {
        val map = GameMap("town", "Town", 2, 1, Water(emptySet()))
        for (x in 0..1) Game.world.read(50 + x, 50)!!.let { square -> map.tiles.copy(square.tiles, 0, 0, x * 64, 0, 64, 64); square.objects.forEach { map.add(it, x * 64, 0) } }
        for (tile in 0..<Tiles.LEVELS * map.tiles.area) if (map.tiles.height[tile].toInt() == 1) map.tiles.height[tile] = 2
        map.lamps += Lamp(0, 70 * Lamp.TILE + 64, 9 * Lamp.TILE + 64, 220, 3, 0x1234)
        val pack = MapFiles.pack(map)
        // RSPSi counts the files of a new map like this: the ground, then the objects
        assertEquals(listOf(2, 1, 0, 0, 0), java.nio.ByteBuffer.wrap(pack).let { data -> List(5) { data.int } })
        assertFalse(MapFiles.hasHighFloors(map))
        map.place = intArrayOf(80, 10)
        fun same(found: MapFiles.Found) {
            assertEquals(2 to 1, found.squaresX to found.squaresY)
            assertFalse(found.hills)
            for (square in found.squares) {
                val (ground, objects) = map.square(square.x, square.y)
                assertArrayEquals(ground, Format.writeGround(square.ground.tiles, 0, 0, square.ground.rest))
                assertArrayEquals(objects, Format.writeObjects(square.objects))
            }
            assertEquals(1, Rest.read(found.squares.single { it.x == 1 }.ground.rest).lamps.size)
        }
        same(open("town.pack" to pack))
        for (inGame in listOf(false, true)) {
            map.inGame = inGame
            val zip = MapFiles.separate(map)
            val names = java.util.zip.ZipInputStream(zip.inputStream()).use { data -> generateSequence { data.nextEntry?.name }.toList() }
            assertEquals(if (inGame) listOf("m80_10.dat", "l80_10.dat", "m81_10.dat", "l81_10.dat") else listOf("m0_0.dat", "l0_0.dat", "m1_0.dat", "l1_0.dat"), names)
            same(open("town-files.zip" to zip).also { assertEquals("town", it.name) })
        }
        assertThrows(IllegalArgumentException::class.java) { open("empty.zip" to ByteArray(0)) }
        map.tiles.overlay[5] = 300
        assertTrue(MapFiles.hasHighFloors(map))
        same(open("town.pack" to MapFiles.pack(map)))
    }

    /** They write the floors in two bytes, and say nothing of it */
    @Test
    fun `the ground of a newer OSRS cache can be read`() {
        val tiles = Tiles(64, 64)
        for (i in tiles.underlay.indices) if (i % 5 == 0) tiles.underlay[i] = (1 + i % 300).toShort()
        for (i in 0..<tiles.area) tiles.height[i] = (i % 60 + 2).toShort()
        tiles.overlay[70] = 400
        tiles.form[70] = 9
        val wide = Format.writeGround(tiles, 0, 0, ByteArray(0))
        assertEquals(-1, wide[0].toInt())
        val found = open("m.dat" to wide.copyOfRange(1, wide.size)).squares.single().ground.tiles
        assertArrayEquals(tiles.underlay, found.underlay)
        assertArrayEquals(tiles.overlay, found.overlay)
        assertArrayEquals(tiles.form, found.form)
        assertArrayEquals(tiles.height, found.height)
    }

    @Test
    fun `land without a height is only made up when its place is known`() {
        // Every tile of all four levels says nothing at all
        val nothing = ByteArray(4 * 64 * 64)
        assertTrue(open("a.dat" to nothing).let { it.hills && it.squares.single().ground.tiles.height[5].toInt() == 0 })
        val known = open("m50_50.dat" to nothing) { x, y -> if (x == 50 * 64 && y == 50 * 64 + 5) 21 else 3 }
        assertFalse(known.hills)
        assertEquals(21, known.squares.single().ground.tiles.height[5].toInt())
        assertEquals(3, known.squares.single().ground.tiles.height[6].toInt())
    }
}
