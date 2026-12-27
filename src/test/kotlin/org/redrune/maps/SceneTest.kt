package org.redrune.maps

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.Timeout
import java.nio.ByteBuffer
import java.nio.ByteOrder

class SceneTest {

    /** How many triangles there are of the ground, of objects, of the bed of the sea, and of what moves */
    private fun triangles(data: ByteArray): List<Int> {
        val input = ByteBuffer.wrap(data).order(ByteOrder.LITTLE_ENDIAN)
        val parts = input.getInt(8)
        val counts = IntArray(4)
        for (part in 0..<parts) counts[input.get(12 + part * 12 + 1).toInt()] += input.getInt(12 + part * 12 + 8) / 3
        return counts.toList()
    }

    @Test
    fun `builds Lumbridge as the client does`() {
        val castle = Game.scenes.run { it.chunk(Game.world, 3216 / 16, 3216 / 16) }
        val (ground, objects) = triangles(castle)
        assertTrue(ground >= 512, "$ground")
        assertTrue(objects > 1000, "$objects")
    }

    @Test
    fun `the sea has a bed`() {
        val sea = Game.scenes.run { it.chunk(Game.world, 3040 / 16, 3180 / 16) }
        assertTrue(triangles(sea)[2] > 0)
        val input = ByteBuffer.wrap(sea).order(ByteOrder.LITTLE_ENDIAN)
        val parts = input.getInt(8)
        val corners = 12 + parts * 12
        val order = corners + input.getInt(0) * 24
        // The bed and what is see-through above it say what colour the water has
        for (part in (0..<parts).map { 12 + it * 12 }.filter { input.get(it + 1).toInt() == 2 || input.get(it + 1).toInt() == 0 && input.get(it + 2).toInt() == 2 }) {
            val first = input.getInt(part + 4)
            assertTrue((first..<first + input.getInt(part + 8)).any { input.getInt(corners + input.getInt(order + it * 4) * 24 + 20) == 0x122B3D })
        }
    }

    @Test
    fun `several can build at once and get the same`() {
        val places = (195..206).flatMap { x -> (198..204).map { x to it } }
        val one = places.map { (x, y) -> Game.scenes.run { it.chunk(Game.world, x, y) } }
        val start = System.nanoTime()
        val two = places.parallelStream().map { (x, y) -> Game.scenes.run { it.chunk(Game.world, x, y) } }.toList()
        println("${places.size} pieces in ${(System.nanoTime() - start) / 1_000_000} ms, ${two.sumOf { it.size } / 1024} KB")
        assertEquals(one.map { it.size }, two.map { it.size })
    }

    /** With fewer clients than there are squares to read, nobody may hold on to one while waiting for the other */
    @Test
    @Timeout(60)
    fun `places that were never read can be built at once`() {
        Game.cache // Left out here without a cache, and not on one of the threads
        val pool = java.util.concurrent.Executors.newFixedThreadPool(12)
        try {
            val all = (0..<48).map { i -> pool.submit<Int> { Game.scenes.run { it.chunk(Game.world, (44 + i % 8) * 4, (53 + i / 8) * 4) }.size } }
            val lands = (0..<6).map { i -> pool.submit<Int> { Game.world.square(40 + i, 52)?.objects?.size ?: 0 } }
            assertTrue(all.all { it.get() > 0 } && lands.sumOf { it.get() } > 0)
        } finally {
            pool.shutdownNow()
        }
    }

    /** The poses of an animation, and how many cycles each of them takes */
    private fun poses(data: ByteArray): Pair<List<ByteArray>, Int> {
        val input = ByteBuffer.wrap(data).order(ByteOrder.LITTLE_ENDIAN)
        val (count, step, cycles) = List(4) { input.getInt() }
        val poses = List(count) { ByteArray(input.getInt()).also(input::get) }
        assertEquals(0, input.remaining())
        assertTrue(count == 0 || cycles in (count - 1) * step + 1..count * step, "$count poses, $step apart, of $cycles")
        return poses to step
    }

    @Test
    fun `the water has ripples that move`() {
        val both = Game.scenes.run { it.ripples() }
        assertEquals(128 * 128 * 16 * 2, both.size)
        val (ripples, flow) = List(2) { which -> ByteArray(both.size / 2) { both[it * 2 + which] } }
        assertTrue(flow.all { it.toInt() and 0xff >= 127 } && flow.distinct().size > 50)
        assertTrue(ripples.all { it in 0..23 } && ripples.any { it > 10 })
        assertFalse(ripples.copyOfRange(0, 128 * 128).contentEquals(ripples.copyOfRange(128 * 128 * 8, 128 * 128 * 9)))
    }

    /** Flat grass with nothing on it but these objects, and a floor over the tiles of [roof] */
    private class Meadow(private val placed: List<Land.Placed>, private val sun: IntArray = intArrayOf(-50, -60, -50), private val roof: IntRange = IntRange.EMPTY) : Land {
        override fun sun(x: Int, y: Int) = sun
        override fun worldX() = 6400
        override fun worldY() = 6400
        override fun underlay(level: Int, x: Int, y: Int) = if (level == 0) 1 + 48 else 0
        override fun overlay(level: Int, x: Int, y: Int) = if (level == 1 && x in roof && y in roof) FLOOR else 0
        override fun shape(level: Int, x: Int, y: Int) = 0
        override fun rotation(level: Int, x: Int, y: Int) = 0
        override fun flags(level: Int, x: Int, y: Int) = 0
        override fun height(level: Int, x: Int, y: Int) = -960 * level
        override fun objects(fromX: Int, fromY: Int, toX: Int, toY: Int) = placed.filter { it.x in fromX..toX && it.y in fromY..toY }
        override fun bed(fromX: Int, fromY: Int, toX: Int, toY: Int): Land.Bed? = null
    }

    private companion object {
        /** The dots along a side of the shadows of a piece, which are 16 on a tile and one more on each side */
        const val SHADE = 258
        const val FLOOR = 1 + 4
        const val WALL = 1415
    }

    /** The shadows of the sun on each level, as [level][row to the north * SHADE + dot to the east] */
    private fun shadows(land: Land, x: Int = 0, y: Int = 0): Map<Int, ByteArray> {
        val data = Game.scenes.run { it.chunk(land, x, y) }
        val input = ByteBuffer.wrap(data).order(ByteOrder.LITTLE_ENDIAN)
        input.position(12 + input.getInt(8) * 12 + input.getInt(0) * 24 + input.getInt(4) * 4)
        input.position(input.position() + 4 + input.getInt(input.position()) * 32)
        return List(input.getInt()) { input.getInt() to ByteArray(SHADE * SHADE).also(input::get) }.toMap().also { assertFalse(input.hasRemaining()) }
    }

    /** From where to where it is all dark, in dots from the south west corner of the piece: west, south, east, north */
    private fun ByteArray.box(): List<Int> {
        val dark = indices.filter { this[it].toInt() == 68 }.map { it % SHADE - 1 to it / SHADE - 1 }
        return listOf(dark.minOf { it.first }, dark.minOf { it.second }, dark.maxOf { it.first }, dark.maxOf { it.second })
    }

    @Test
    fun `walls have a shadow on the side away from the sun`() {
        // On the west side of its tile, from the south to the north. The light goes to the north east.
        val wall = listOf(Land.Placed(1, WALL, 0, 0, 0, 4, 4))
        val (west, south, east, north) = shadows(Meadow(wall)).getValue(0).box()
        assertTrue(west in 4 * 16 - 1..4 * 16 + 1 && south in 4 * 16 - 1..4 * 16 + 1, "$west, $south")
        assertTrue(east in 5 * 16..7 * 16 && north in 6 * 16..7 * 16, "$east, $north")
        val turned = shadows(Meadow(wall, intArrayOf(50, -60, 50))).getValue(0).box()
        assertTrue(turned[0] in 2 * 16..3 * 16 && turned[2] <= 4 * 16 + 4 && turned[1] in 2 * 16..4 * 16, "$turned")
        val low = shadows(Meadow(wall, intArrayOf(-100, -40, 0))).getValue(0).box()
        assertTrue(low[2] > east + 16 && low[3] <= 5 * 16 + 1, "$low")
        assertEquals(emptyMap<Int, ByteArray>(), shadows(Meadow(emptyList())))
    }

    /** The edge of a shadow is lighter, and only dots of the client's five kinds are there */
    @Test
    fun `shadows go on in the next piece`() {
        val wall = listOf(Land.Placed(1, WALL, 0, 0, 0, 15, 8))
        val left = shadows(Meadow(wall)).getValue(0)
        val right = shadows(Meadow(wall), 1).getValue(0)
        assertTrue(right.any { it.toInt() == 68 })
        for (y in 0..<SHADE) for (x in 0..1) assertEquals(left[y * SHADE + 256 + x], right[y * SHADE + x], "$x, $y")
        assertTrue(left.distinct().all { it.toInt() in setOf(0, 17, 34, 51, 68) } && left.any { it.toInt() == 17 })
        // A sun that is low reaches further than what is mostly looked at around a piece
        assertTrue(shadows(Meadow(listOf(Land.Placed(1, WALL, 0, 1, 1, 2, 8)), intArrayOf(-100, -12, 0)), 1).isNotEmpty())
    }

    @Test
    fun `floors have a shadow on what is below them`() {
        val roof = shadows(Meadow(emptyList(), roof = 4..7))
        assertEquals(setOf(0), roof.keys)
        // 960 down is 960 * 213 / 256 to the side, which is 25 dots
        assertEquals(listOf(4 * 16 + 24, 4 * 16 + 24, 8 * 16 + 23, 8 * 16 + 23), roof.getValue(0).box())
    }

    @Test
    fun `objects that the game gives no shadow have none`() {
        fun shadow(id: Int) = Game.scenes.run { scene -> scene.objectValues(id).first { it[0] == "hardshadow" }[1] } == "true"
        val without = Game.scenes.run { scene -> (0..20000).first { id -> scene.objectInfo(id).let { 10 in it.shapes && it.solid && !it.moves } && scene.objectValues(id).any { it[0] == "hardshadow" && it[1] == "false" } } }
        assertTrue(shadow(1276) && !shadow(without))
        assertTrue(shadows(Meadow(listOf(Land.Placed(1, 1276, 10, 0, 0, 5, 5)))).isNotEmpty())
        assertEquals(emptyMap<Int, ByteArray>(), shadows(Meadow(listOf(Land.Placed(1, without, 10, 0, 0, 5, 5)))))
    }

    /** A corner of a triangle: where it is, which way it looks, its colour, and the number of its object */
    private data class Corner(val place: List<Int>, val normal: List<Int>, val light: Int, val number: Int)

    private fun corners(data: ByteArray): List<Corner> {
        val input = ByteBuffer.wrap(data).order(ByteOrder.LITTLE_ENDIAN)
        val first = 12 + input.getInt(8) * 12
        return List(input.getInt(0)) { i ->
            val at = first + i * 24
            Corner(List(3) { input.getShort(at + it * 2).toInt() }, List(3) { input.get(at + 8 + it).toInt() }, (12..14).sumOf { input.get(at + it).toInt() and 0xff }, input.getInt(at + 20))
        }
    }

    /** They had a seam at each piece, and the game has none */
    @Test
    fun `walls that touch share their light`() {
        fun wall(vararg numbers: Int) = corners(Game.scenes.run { scene -> scene.chunk(Meadow(numbers.map { Land.Placed(it, 1415, 0, 0, 0, 8, 6 + it) }), 0, 0) }).filter { it.number in numbers }
        fun seam(corners: List<Corner>) = corners.filter { it.place[2] == 8 * 512 }
        val alone = wall(1)
        val both = wall(1, 2)
        val (one, other) = listOf(1, 2).map { number -> seam(both).filter { it.number == number } }
        assertTrue(one.isNotEmpty() && other.isNotEmpty())
        assertTrue(one.any { a -> alone.none { it.place == a.place && it.normal == a.normal } }, "The wall beside it changes nothing")
        val shared = one.map { it.place }.toSet() intersect other.map { it.place }.toSet()
        assertTrue(shared.isNotEmpty())
        for (place in shared) assertTrue(one.filter { it.place == place }.map { it.normal }.any { normal -> other.any { it.place == place && it.normal == normal } }, "$place")
    }

    @Test
    fun `the ground is darker beside a wall`() {
        val ground = corners(Game.scenes.run { it.chunk(Meadow(listOf(Land.Placed(1, 1415, 0, 0, 0, 8, 8))), 0, 0) }).filter { it.number == 0 }
        fun light(x: Int, y: Int) = ground.filter { it.place[0] == x * 512 && it.place[2] == y * 512 }.maxOf { it.light }
        assertTrue(light(8, 8) < light(2, 2), "${light(8, 8)} and ${light(2, 2)}")
        assertEquals(light(2, 2), light(14, 14))
    }

    @Test
    fun `textures know how they shine`() {
        fun texture(id: Int) = Game.scenes.run { it.texture(id) }
        assertEquals(listOf(1, 2, 5, 6, 7), listOf(494, 668, 646, 89, 407).map { texture(it).effect })
        // How much each dot shines or mirrors
        for (id in listOf(494, 407)) assertTrue(texture(id).dots.filterIndexed { i, _ -> i % 4 == 3 }.distinct().size > 1, "$id")
        assertEquals(listOf(true, false), listOf(779, 407).map { texture(it).added })
        val mirror = Game.scenes.run { it.mirror() }
        assertEquals(6 * 128 * 128 * 3, mirror.size)
        assertTrue(mirror.distinct().size > 20) // all six sides are the same grey clouds
    }

    @Test
    fun `people move their legs`() {
        for (way in listOf(Scene.STAND, Scene.WALK, Scene.RUN)) {
            val (poses) = poses(Game.scenes.run { it.npcPoses(1, 1426, way) })
            assertTrue(poses.size > 5 && poses.distinctBy { it.contentHashCode() }.size > poses.size / 2, "${poses.size}")
        }
    }

    @Test
    fun `objects with an animation move, and others do not`() {
        val fountain = Game.scenes.run { scene -> (0..60000).firstOrNull { id -> scene.objectInfo(id).let { it.moves && 10 in it.shapes && it.name == "Fountain" } } }!!
        val alone = Game.scenes.run { it.`object`(fountain, 10, 0) }
        assertTrue(triangles(alone)[3] > 0)
        val input = ByteBuffer.wrap(alone).order(ByteOrder.LITTLE_ENDIAN)
        val end = alone.size - 4 - 32 // after it is only that there are no shadows
        assertEquals(0, input.getInt(end + 32))
        assertEquals(listOf(1, 1, fountain, 10, 0), listOf(input.getInt(end - 4), input.getInt(end), input.getInt(end + 20), input.getInt(end + 24), input.getInt(end + 28)))
        val (poses) = poses(Game.scenes.run { it.objectPoses(fountain, 10, 0) })
        assertTrue(poses.distinctBy { it.contentHashCode() }.size > 3, "${poses.size}")
        assertEquals(0, poses(Game.scenes.run { it.objectPoses(1276, 10, 0) }).first.size)
    }

    /** How high the highest corner of a model is */
    private fun top(data: ByteArray): Int {
        val input = ByteBuffer.wrap(data).order(ByteOrder.LITTLE_ENDIAN)
        val corners = 12 + input.getInt(8) * 12
        return (0..<input.getInt(0)).maxOf { input.getShort(corners + it * 24 + 2).toInt() }
    }

    /** The flames of a torch on the wall of Lumbridge came through the floor above it */
    @Test
    fun `what does not move stands as in its animation`() {
        val torch = Game.scenes.run { it.`object`(33799, 4, 0) }
        val (poses) = poses(Game.scenes.run { it.objectPoses(33799, 4, 0) })
        assertEquals(top(poses.first()), top(torch))
    }

    @Test
    fun `objects and NPCs have models`() {
        assertTrue(triangles(Game.scenes.run { it.`object`(1276, 10, 0) })[1] > 20) // a tree
        assertTrue(triangles(Game.scenes.run { it.npc(1) })[1] > 100) // a man
        val tree = Game.scenes.run { it.objectInfo(1276) }
        assertEquals("Tree", tree.name)
        assertEquals("Man", Game.scenes.run { it.npcInfo(1) }.name)
    }

    @Test
    fun `floors and textures are there`() {
        val overlays = Game.scenes.run { it.overlays() }
        assertTrue(overlays.any { it.water })
        assertTrue(Game.scenes.run { it.underlays() }.size > 100)
        // Without its tint the page draws a floor in black
        val floors = Game.scenes.run { it.underlays() } + overlays
        assertEquals(floors.map { it.tint }, floors.map { Catalog.Ground(it, 0).tint })
        assertTrue(floors.filter { it.texture >= 0 && it.rgb > 0 }.all { it.tint and 0xffffff != 0 })
        val water = overlays.first { it.water }
        assertTrue(Game.scenes.run { it.texture(water.texture) }.dots.size >= 64 * 64 * 4)
    }

    @Test
    fun `the small map is the one of the game`() {
        val dots = Game.scenes.run { it.plan(Game.world, 50 * 4 + 2, 50 * 4 + 2, 0) } // east of the castle of Lumbridge
        assertEquals(64 * 64, dots.size)
        // The river, as a client with OpenGL has it before it makes all of it a bit different by chance
        assertTrue(dots.count { it and 0xffffff == 0x8494ac } > 300)
        val upstairs = Game.scenes.run { it.plan(Game.world, 50 * 4 + 2, 50 * 4 + 2, 1) }
        assertTrue(upstairs.count { it and 0xffffff == 0 } > dots.count { it and 0xffffff == 0 } + 1000, "There is not much on the first floor")
    }

    @Test
    fun `the small map has the pictures of the game`() = Game.scenes.run { scene ->
        val compass = scene.mark("compass", 0)
        assertTrue(compass.width > 30 && compass.dots.any { it ushr 24 == 255 })
        val dot = scene.mark("mapdots", 1) // yellow, for NPCs
        assertTrue(dot.width < 10 && dot.dots.any { it == 0xfffefe11.toInt() }, "${dot.dots.map(Integer::toHexString)}")
        assertEquals(null, scene.mark("mapdots", 99))
        assertEquals(null, scene.mark("nothing like that", 0))
    }

    @Test
    fun `walls that nobody can see are known`() {
        fun hidden(id: Int) = Game.scenes.run { Catalog.isHiddenWall(it, it.objectInfo(id)) }
        assertEquals(listOf(83, 84, 85, 4909), listOf(83, 84, 85, 4909, 45326, 33653, 33706, 45188, 1276).filter(::hidden)) // 85 is beside the river of Lumbridge
    }

    @Test
    fun `walls know which side they can be seen from`() {
        fun side(id: Int) = Game.scenes.run { Catalog.sideOf(it, it.objectInfo(id)) }
        assertEquals(List(2) { Catalog.OUTSIDE }, listOf(6000, 31045).map(::side), "Walls of caves")
        assertEquals(List(3) { Catalog.BOTH }, listOf(7199, 1415, 1902).map(::side), "Walls of houses")
        assertEquals(Catalog.INSIDE, side(48409))
        assertEquals(List(5) { Catalog.OUTSIDE }, listOf(7214, 10762, 31366, 38752, 48051).map(::side), "Walls with a dark back")
        assertEquals(Catalog.BOTH, side(1276), "A tree is no wall")
        assertEquals(List(3) { Catalog.NOTHING }, listOf(25636, 52263, 12231).map(::side), "Two specks and a black wall")
    }

    @Test
    fun `corners of walls are those of the game`() {
        // A room from 10 to 13 with its walls on its own tiles, and a cave of the same size with its walls around it
        val room = listOf(Spot(1, 0, 0, 0, 10, 12), Spot(2, 9, 0, 0, 10, 13), Spot(1, 0, 1, 0, 11, 13), Spot(1, 0, 1, 0, 12, 13), Spot(2, 9, 1, 0, 13, 13), Spot(1, 0, 2, 0, 13, 12))
        val cave = listOf(Spot(5, 0, 1, 1, 20, 19), Spot(5, 0, 1, 1, 21, 19), Spot(6, 1, 0, 1, 22, 19), Spot(5, 0, 0, 1, 22, 20), Spot(5, 0, 0, 1, 22, 21), Spot(6, 1, 3, 1, 22, 22), Spot(5, 0, 3, 1, 21, 22))
        val corners = Catalog.Corners().apply { read(room); read(cave) }
        assertEquals(listOf(2, 9), corners.inner(1)!!.toList())
        assertEquals(listOf(6, 1), corners.outer(5)!!.toList())
        assertEquals(null, corners.outer(1))
        assertEquals(null, corners.inner(5))
    }

    @Test
    fun `all values of an object can be read`() {
        val values = Game.scenes.run { it.objectValues(1276) }.associate { it[0] to it[1] }
        assertTrue(values.size > 60)
        assertEquals("Tree", values["name"])
        assertEquals("2", values["width"])
        assertEquals("10", values["modelShapes"])
    }

    @Test
    fun `objects have the signs of the small map`() {
        val signs = Game.world.objects(50 * 64, 50 * 64, 50 * 64 + 63, 50 * 64 + 63).associate { it.id to Game.scenes.run { scene -> scene.signOf(it.id) } }.values.filter { it >= 0 }.distinct()
        assertTrue(signs.size > 5)
        val pictures = signs.mapNotNull { id -> Game.scenes.run { it.sign(id) } }
        assertTrue(pictures.isNotEmpty() && pictures.all { it.dots.size == it.width * it.height && it.width in 5..40 && it.dots.any { dot -> dot ushr 24 == 255 } })
        assertEquals(-1, Game.scenes.run { it.signOf(1276) }, "A tree has none")
    }

    @Test
    fun `pieces of the world map fit together, with the names on them`() = Game.scenes.run { scene ->
        val surface = scene.worldAreas().single { it.name == "RuneScape Surface" }
        assertTrue(surface.parts.any { it[1] == it[5] && 3222 in it[1]..it[3] && 3218 in it[2]..it[4] })
        assertTrue(scene.worldNames(surface.id).any { it.text == "Lumbridge" && it.x in 3200..3250 && it.y in 3190..3240 })
        for (dots in listOf(2, 3, 4, 8)) {
            val side = 64 * dots
            val whole = scene.worldMap(surface.id, 3200, 3200, 128, dots, true)
            for (i in 0..1) for (j in 0..1) {
                val part = scene.worldMap(surface.id, 3200 + i * 64, 3200 + j * 64, 64, dots, true)
                for (y in 0..<side) for (x in 0..<side) assertEquals(whole[(y + (1 - j) * side) * side * 2 + x + i * side], part[y * side + x], "$dots dots, piece $i $j, dot $x $y")
            }
        }
        assertFalse(scene.worldMap(surface.id, 3200, 3200, 64, 4, true).contentEquals(scene.worldMap(surface.id, 3200, 3200, 64, 4, false)))
    }

    @Test
    fun `every world map can be drawn`() = Game.scenes.run { scene ->
        val areas = scene.worldAreas()
        assertTrue(areas.size > 30)
        for (area in areas) {
            val side = maxOf(area.width, area.height)
            val dots = scene.worldMap(area.id, area.x, area.y, side, 1, true)
            assertEquals(side * side, dots.size)
            assertTrue(dots.distinct().size > 1, area.name)
        }
    }

    @Test
    fun `a sign of the small map is on something that nobody sees`() {
        fun only(id: Int, uses: Int = 1) = Game.scenes.run { Catalog.isOnlySign(it, id, uses) }
        assertTrue(only(2738) && only(2739))
        // One without looks is only taken if the game has it on its maps
        assertTrue(only(79644) && !only(79644, 0))
        assertTrue(!only(10536), "A stepping stone")
        assertTrue(!only(9393), "Plants with a sign")
        assertTrue(!only(1276), "A tree")
    }
}
