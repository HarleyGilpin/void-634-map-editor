package org.redrune.maps

import com.google.gson.Gson
import org.redrune.osrs.Cache
import java.awt.image.BufferedImage
import java.io.ByteArrayOutputStream
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.ConcurrentHashMap
import java.util.stream.IntStream
import javax.imageio.ImageIO

/** What the game has to build with, and where it uses it. Going through the whole world takes a while, so that is kept in a file. */
class Catalog(private val cacheFolder: File, private val keys: File, private val workers: () -> Scenes, private val kept: File) {

    /**
     * @param uses how often the world has it, and [shape] is the one it mostly has there. A [hidden] wall stops players, and nobody can see it. [side] is
     * where a wall can be seen from, see [sideOf]. [inner] and [outer] are the object and the shape that the game mostly closes its corners with, see [Corners].
     */
    class Thing(val id: Int, val name: String, val width: Int, val length: Int, val shapes: IntArray, val options: List<String>, val solid: Boolean, val moves: Boolean, val uses: Int, val shape: Int, val hidden: Boolean, val side: Int, val inner: IntArray? = null, val outer: IntArray? = null)

    /** @param onMap whether the small map shows a dot for it */
    class Person(val id: Int, val name: String, val size: Int, val combat: Int, val options: List<String>, val onMap: Boolean)

    /** What the page has to know of a floor. It draws a picture of it from the [texture] in its [tint]. */
    class Ground(val id: Int, val rgb: Int, val tint: Int, val texture: Int, val size: Int, val water: Boolean, val uses: Int, val seen: Int) {
        constructor(floor: Scene.Floor, uses: Int) : this(floor.id, floor.rgb, floor.tint, floor.texture, floor.size, floor.water, uses, floor.seen)
    }

    class Place(val name: String, val x: Int, val y: Int)

    /**
     * A sign of the small map, such as the one of a bank. The client draws it for an object that has it.
     *
     * @param id the number of its picture, and [object] the one that the game mostly puts it on the map with: something on the ground that nobody can
     * see. It is null if only things that one can see have this sign, and [seen] is one of those.
     * [where] is the tile of the world that has it and is nearest to Lumbridge, where everybody knows the way.
     */
    class MapSign(val id: Int, val `object`: Int?, val seen: Int?, val uses: Int, val where: IntArray?)

    class All(val things: List<Thing>, val people: List<Person>, val underlays: List<Ground>, val overlays: List<Ground>, val places: List<Place>, val signs: List<MapSign>, val carriers: List<IntArray>, val left: Int, val bottom: Int, val width: Int, val height: Int)

    private val scenes get() = workers()

    /** From 0 to 1, for the page */
    @Volatile var progress = 0.0
        private set

    val floors by lazy { scenes.run { it.underlays() } to scenes.run { it.overlays() } }

    private val file = File(kept, "catalog.json")
    private val picture = File(kept, "world.png")

    fun worldPicture() = picture.readBytes()

    fun load(): All {
        // The maps of the owner change other files than these, and are not in the catalog
        val stamp = "$VERSION " + listOf(2, 16, 18, 26).joinToString(" ") { File(cacheFolder, "main_file_cache.idx$it").run { "${length()} ${lastModified()}" } }
            // Keys that were added open more of the world
            .plus(keys.list()?.size?.let { " $it" }.orEmpty())
        val known = File(kept, "catalog.txt")
        if (known.exists() && known.readText() == stamp && file.exists() && picture.exists()) {
            progress = 1.0
            return file.reader().use { Gson().fromJson(it, All::class.java) }
        }
        kept.mkdirs()
        val all = make()
        file.writer().use { Gson().toJson(all, it) }
        known.writeText(stamp)
        progress = 1.0
        return all
    }

    private fun make(): All = Cache(cacheFolder).use { cache ->
        val world = World(cache, keys) { _, _ -> 20 }
        val (underlays, overlays) = floors
        val under = underlays.associateBy { it.id }
        val over = overlays.associateBy { it.id }
        val underUses = HashMap<Int, Int>()
        val overUses = HashMap<Int, Int>()
        val uses = HashMap<Int, IntArray>()
        val near = HashMap<Int, IntArray>()
        val corners = Corners()
        val squares = world.squares
        val left = squares.minOf { it.first }
        val bottom = squares.minOf { it.second }
        val width = squares.maxOf { it.first } - left + 1
        val height = squares.maxOf { it.second } - bottom + 1
        val image = BufferedImage(width * DOTS, height * DOTS, BufferedImage.TYPE_INT_ARGB)
        for ((i, at) in squares.withIndex()) {
            progress = 0.6 * i / squares.size
            val square = world.read(at.first, at.second) ?: continue
            for (tile in 0..<square.tiles.area) {
                square.tiles.underlay[tile].toInt().let { if (it != 0) underUses.merge((it and 0xffff) - 1, 1, Int::plus) }
                square.tiles.overlay[tile].toInt().let { if (it != 0) overUses.merge((it and 0xffff) - 1, 1, Int::plus) }
            }
            corners.read(square.objects)
            for (one in square.objects) {
                uses.getOrPut(one.id) { IntArray(23) }[one.shape.coerceAtMost(22)]++
                if (one.level == 0) near.merge(one.id, intArrayOf(at.first * 64 + one.x, at.second * 64 + one.y)) { a, b -> if (far(b) < far(a)) b else a }
            }
            paint(square.tiles, under, over, 64 / DOTS) { x, y, rgb -> image.setRGB((at.first - left) * DOTS + x, (height - at.second + bottom) * DOTS - 1 - y, rgb) }
        }
        ImageIO.write(image, "png", picture)

        val objects = ids(cache, 16, 8)
        val seen = ConcurrentHashMap.newKeySet<Int>()
        val textures = ConcurrentHashMap<Int, Double>()
        val things = IntStream.range(0, objects.size / 500 + 1).parallel().mapToObj { part ->
            scenes.run { scene ->
                objects.drop(part * 500).take(500).mapNotNull { id ->
                    seen += id
                    progress = 0.6 + 0.35 * seen.size / objects.size
                    val info = try { scene.objectInfo(id) } catch (_: RuntimeException) { return@mapNotNull null }
                    if (info.shapes.isEmpty()) return@mapNotNull null
                    val used = uses[id]
                    val shape = used?.indices?.maxBy { used[it] } ?: info.shapes.first()
                    Thing(id, info.name.takeIf { it != "null" } ?: "", info.width, info.length, info.shapes, info.options.orEmpty().filterNotNull(), info.solid, info.moves, used?.sum() ?: 0, shape, info.solid && isHiddenWall(scene, info), sideOf(scene, info, textures), corners.inner(id), corners.outer(id))
                }
            }
        }.toList().flatten()
        val people = ids(cache, 18, 7).chunked(500).flatMap { part ->
            scenes.run { scene ->
                part.mapNotNull { id -> try { scene.npcInfo(id) } catch (_: RuntimeException) { null }?.takeIf { it.hasModel }?.let { Person(id, it.name.takeIf { name -> name != "null" } ?: "", it.size, it.combat, it.options.orEmpty().filterNotNull(), it.onMap) } }
            }
        }
        progress = 0.97
        val (signs, carriers) = signs(objects, near) { uses[it]?.sum() ?: 0 }
        fun grounds(floors: List<Scene.Floor>, uses: Map<Int, Int>) = floors.map { Ground(it, uses[it.id] ?: 0) }
        All(things, people, grounds(underlays, underUses), grounds(overlays, overUses), places(cache), signs, carriers, left, bottom, width, height)
    }

    /** The signs, and each object that has one with the number of it */
    private fun signs(objects: List<Int>, near: Map<Int, IntArray>, uses: (Int) -> Int): Pair<List<MapSign>, List<IntArray>> = scenes.run { scene ->
        val with = objects.mapNotNull { id -> try { scene.signOf(id) } catch (_: RuntimeException) { -1 }.takeIf { it >= 0 }?.let { id to it } }.groupBy({ it.second }, { it.first })
        val signs = with.mapNotNull { (sign, all) ->
            val picture = scene.sign(sign) ?: return@mapNotNull null
            val best = compareBy<Int>({ uses(it) }, { -it })
            val unseen = all.filter { isOnlySign(scene, it, uses(it)) }.maxWithOrNull(best)
            picture.dots.asList() to MapSign(sign, unseen, if (unseen == null) all.maxWith(best) else null, all.sumOf(uses), all.mapNotNull(near::get).minByOrNull(::far))
        }.groupBy({ it.first }, { it.second }).values.map { same -> same.maxWith(compareBy({ it.`object` != null }, { it.uses }, { -it.id })) }.sortedWith(compareBy({ -it.uses }, { it.id }))
        signs to with.flatMap { (sign, all) -> if (scene.sign(sign) == null) emptyList() else all.map { intArrayOf(it, sign) } }
    }

    private fun far(tile: IntArray) = Math.hypot(tile[0] - 3222.0, tile[1] - 3218.0)

    /**
     * How the walls of the game go around corners. A wall that is not turned stands at the west side of its tile. Going north along it, there is an inner
     * corner where the next wall goes on to the east, as in a room with its walls on its own tiles, and an outer one where it goes on to the west, as in
     * a cave, whose walls stand on the tiles around it. Corners between two of the same wall say most. Many walls stand in a row with others that look
     * like them, so if there are none, those between it and another wall count.
     */
    class Corners {

        private class Seen { val same = HashMap<Int, HashMap<Pair<Int, Int>, Int>>(); val mixed = HashMap<Int, HashMap<Pair<Int, Int>, Int>>() }

        private val inner = Seen()
        private val outer = Seen()

        /** @param objects those of one square */
        fun read(objects: List<Spot>) {
            val walls = HashMap<Int, Spot>()
            fun at(x: Int, y: Int, level: Int) = if (x in 0..63 && y in 0..63) walls[level shl 12 or (x shl 6) or y] else null
            for (one in objects) if (one.shape < 4 || one.shape == 9) walls[one.level shl 12 or (one.x shl 6) or one.y] = one
            for (one in walls.values) {
                if (one.shape != 0) continue
                fun from(x: Int, y: Int): Spot? {
                    var (i, j) = x to y
                    repeat(one.rotation) { val before = i; i = j; j = -before }
                    return at(one.x + i, one.y + j, one.level)
                }
                val corner = from(0, 1) ?: continue
                fun count(next: Spot?, turned: Int, own: Int, shapes: Set<Int>, into: Seen) {
                    if (next == null || next.shape != 0 || next.rotation != one.rotation + turned and 3) return
                    if (corner.shape !in shapes || corner.rotation != one.rotation + own and 3) return
                    for (id in setOf(one.id, next.id)) (if (one.id == next.id) into.same else into.mixed).getOrPut(id) { HashMap() }.merge(corner.id to corner.shape, 1, Int::plus)
                }
                count(from(1, 1), 1, 0, setOf(2, 9), inner)
                count(from(-1, 1), 3, 3, setOf(1, 3), outer)
            }
        }

        fun inner(id: Int) = most(inner, id)

        fun outer(id: Int) = most(outer, id)

        private fun most(all: Seen, id: Int) = (all.same[id] ?: all.mixed[id])?.entries?.maxWith(compareBy({ it.value }, { -it.key.first }))?.key?.toList()?.toIntArray()
    }

    /** The numbers of all objects, also of those that have no looks */
    fun objects(cache: Cache): Set<Int> = ids(cache, 16, 8).toHashSet()

    private fun ids(cache: Cache, index: Int, bits: Int) = cache.table(index).groups.flatMap { (group, entry) -> entry.files.map { group shl bits or it } }

    /** The names on the world map of the game, at the places they are written on */
    private fun places(cache: Cache): List<Place> {
        val groups = cache.table(WORLD_MAP).groups.entries.associate { it.value.name to it.key }
        val found = LinkedHashMap<Pair<String, Int>, Place>()
        for (data in cache.files(WORLD_MAP, groups[Format.hash("details")] ?: return emptyList()).values) {
            val file = data.takeWhile { it.toInt() != 0 }.toByteArray().toString(Charsets.ISO_8859_1)
            for (element in cache.files(WORLD_MAP, groups[Format.hash(file + "_staticelements")] ?: continue).values) {
                val input = java.nio.ByteBuffer.wrap(element)
                val at = input.int
                val name = scenes.run { it.placeName(input.short.toInt() and 0xffff) }?.replace("<br>", " ")?.trim() ?: continue
                val x = at shr 14 and 0x3fff
                val y = at and 0x3fff
                found.putIfAbsent(name to (x shr 7 shl 8 or (y shr 7)), Place(name, x, y))
            }
        }
        return found.values.sortedBy { it.name }
    }

    /** A picture of a map from above, with a dot for each tile */
    fun picture(tiles: Tiles): ByteArray {
        val (underlays, overlays) = floors
        val image = BufferedImage(tiles.width, tiles.length, BufferedImage.TYPE_INT_ARGB)
        paint(tiles, underlays.associateBy { it.id }, overlays.associateBy { it.id }, 1) { x, y, rgb -> image.setRGB(x, tiles.length - 1 - y, rgb) }
        return ByteArrayOutputStream().also { ImageIO.write(image, "png", it) }.toByteArray()
    }

    private fun paint(tiles: Tiles, underlays: Map<Int, Scene.Floor>, overlays: Map<Int, Scene.Floor>, step: Int, dot: (Int, Int, Int) -> Unit) {
        for (x in 0..<tiles.width / step) for (y in 0..<tiles.length / step) {
            val tile = tiles.at(0, x * step, y * step)
            val over = overlays[(tiles.overlay[tile].toInt() and 0xffff) - 1]?.seen ?: -1
            val under = underlays[(tiles.underlay[tile].toInt() and 0xffff) - 1]?.rgb ?: -1
            val rgb = if (over > 0) over else under
            if (rgb <= 0) continue
            // Slopes to the south east are darker, as if the sun were in the north west
            val slope = tiles.height[tiles.at(0, minOf(x * step + 1, tiles.width - 1), y * step)] - tiles.height[tile]
            val light = (100 + slope * 6).coerceIn(70, 125)
            fun part(shift: Int) = ((rgb shr shift and 255) * light / 100).coerceAtMost(255) shl shift
            dot(x, y, 255 shl 24 or part(16) or part(8) or part(0))
        }
    }

    companion object {
        /** The dots for each square of 64 tiles on the picture of the world */
        private const val DOTS = 32
        private const val WORLD_MAP = 23

        /** Goes up when the files have to be made again */
        private const val VERSION = 11

        /** The shape of what lies on the ground */
        private const val GROUND = 22

        /** The game has walls that only stop players, such as beside a river. Their model is a dot, while the smallest real one is as wide as an eighth of a tile. */
        private const val DOT = 16

        const val BOTH = 0
        const val OUTSIDE = 1
        const val INSIDE = 2

        /** A wall without any looks: it is all black, or no more than a speck */
        const val NOTHING = 3

        /** Less of a wall than this part of its other side is nothing that one would see as a wall. Of the 3000 walls that the game uses most, 11 have from 0.15 to 0.3, and the others much less or much more. */
        private const val BACK = 0.2

        /** Out of 255. The dark backs of walls are at 17 or less, and the darkest that is there to be seen at 30. */
        private const val DARK = 24

        /** Of the 512 parts of a tile. Some walls are one triangle of 2 by 1, for something that is not to be seen. */
        private const val SPECK = 8

        /**
         * Many walls are there for one side only, such as those of a cave: on the other one there is nothing to see. A wall that is not turned stands at
         * the west side of its tile, so that [OUTSIDE] is seen from the west, and [INSIDE] from its own tile.
         *
         * The back of many has something that is nearly black, which nobody is meant to see: of the walls that stand between land and nothing in the
         * game, those have their other side to the land. So that does not count, unless all of the wall is like that.
         */
        fun sideOf(scene: Scene, info: Scene.ObjectInfo, textures: MutableMap<Int, Double> = HashMap()): Int {
            if (0 !in info.shapes) return BOTH
            val model = try { scene.`object`(info.id, 0, 0) } catch (_: RuntimeException) { return BOTH }
            val input = ByteBuffer.wrap(model).order(ByteOrder.LITTLE_ENDIAN)
            val corners = 12 + input.getInt(8) * 12
            val numbers = corners + input.getInt(0) * 24
            val sizes = (0..2).map { axis -> (0..<input.getInt(0)).map { input.getShort(12 + input.getInt(8) * 12 + it * 24 + axis * 2).toInt() } }
            if (sizes.all { it.isEmpty() || it.max() - it.min() < SPECK }) return NOTHING
            var seen = false
            var west = 0.0
            var east = 0.0
            var darkWest = 0.0
            var darkEast = 0.0
            for (triangle in 0..<input.getInt(4) / 3) {
                val at = IntArray(3) { i -> corners + input.getInt(numbers + (triangle * 3 + i) * 4) * 24 }
                val p = Array(3) { i -> DoubleArray(3) { axis -> input.getShort(at[i] + axis * 2).toDouble() } }
                fun side(i: Int, axis: Int) = p[i][axis] - p[0][axis]
                val texture = input.getShort(at[0] + 6).toInt() and 0xffff
                val own = at.sumOf { corner -> (12..14).sumOf { input.get(corner + it).toInt() and 255 } } / 9.0
                val light = if (texture == 65535) own else own / 255 * textures.getOrPut(texture) { brightness(scene, texture) }
                if (light >= DARK) seen = true
                // The page has north as less, which turns the triangles around
                val x = -(side(1, 1) * side(2, 2) - side(1, 2) * side(2, 1))
                val up = side(1, 2) * side(2, 0) - side(1, 0) * side(2, 2)
                val north = side(1, 0) * side(2, 1) - side(1, 1) * side(2, 0)
                if (Math.abs(x) < Math.abs(up) || Math.abs(x) < Math.abs(north)) continue
                if (x > 0) east += x else west -= x
                if (light < DARK) if (x > 0) darkEast += x else darkWest -= x
            }
            if (!seen) return NOTHING
            if (maxOf(east - darkEast, west - darkWest) >= maxOf(east, west) * BACK) { east -= darkEast; west -= darkWest }
            return if (west > 0 && east < west * BACK) OUTSIDE else if (east > 0 && west < east * BACK) INSIDE else BOTH
        }

        /** How light a texture is, out of 255 */
        private fun brightness(scene: Scene, id: Int): Double {
            val dots = scene.texture(id)?.dots() ?: return 255.0
            val solid = (0..<dots.size / 4).filter { dots[it * 4 + 3].toInt() != 0 }
            return if (solid.isEmpty()) 0.0 else solid.sumOf { dot -> (0..2).sumOf { dots[dot * 4 + it].toInt() and 255 } } / 3.0 / solid.size
        }

        fun isHiddenWall(scene: Scene, info: Scene.ObjectInfo): Boolean {
            val shape = info.shapes.firstOrNull { it == 0 || it == 2 } ?: return false
            val model = try { scene.`object`(info.id, shape, 0) } catch (_: RuntimeException) { return false }
            val input = ByteBuffer.wrap(model).order(ByteOrder.LITTLE_ENDIAN)
            val corners = 12 + input.getInt(8) * 12
            // Without any model it can be a door that is only seen during a quest. The square corner of such a wall is a dot at each of its two sides.
            return input.getInt(0) in 3..6 && (0..<input.getInt(4) / 3).all { triangle ->
                val points = (0..2).map { corners + input.getInt(corners + input.getInt(0) * 24 + (triangle * 3 + it) * 4) * 24 }
                (0..2).all { axis -> points.maxOf { input.getShort(it + axis * 2) } - points.minOf { input.getShort(it + axis * 2) } <= DOT }
            }
        }

        /** Whether an object is there for nothing but its sign: it has no name, players walk over it, and it has no looks or lies under the ground */
        fun isOnlySign(scene: Scene, id: Int, uses: Int): Boolean {
            val info = scene.objectInfo(id)
            val values = scene.objectValues(id).associate { it[0] to it[1] }
            if (info.name != "null" || info.options.orEmpty().any { it != null && it != "Examine" } || values["blockwalk"] == "1" || values["multiloc"] != "null" || info.width * info.length != 1) return false
            // One without looks can only be put down if the game does so too
            if (info.shapes.isEmpty()) return uses > 0
            if (info.shapes.any { it != GROUND }) return false
            val input = ByteBuffer.wrap(scene.`object`(id, GROUND, 0)).order(ByteOrder.LITTLE_ENDIAN)
            val corners = 12 + input.getInt(8) * 12
            return (0..<input.getInt(0)).all { input.getShort(corners + it * 24 + 2) < 0 }
        }
    }
}
