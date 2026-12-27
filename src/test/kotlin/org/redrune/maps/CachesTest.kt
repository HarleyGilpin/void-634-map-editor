package org.redrune.maps

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.redrune.osrs.Cache
import java.io.File

/** Loads a cache from another folder. That one may never change. */
class CachesTest {

    private fun state(folder: File) = Folders.files(folder).map { Triple(it.name, it.length(), it.lastModified()) }

    @Test
    fun `a map goes into a copy of a loaded cache`(@TempDir root: File) {
        val source = Game.cache
        val before = state(source)
        val caches = Caches(root)
        assertTrue(caches.last()!!.isServer)

        val game = caches.find(source.parentFile.path) // the folder around it will do
        assertEquals(source.canonicalPath, game.source.path)
        assertFalse(game.isServer)
        assertEquals(1, caches.list().size, "Nothing is kept before it is known to be good")
        Caches.check(game)
        caches.keep(game)
        caches.remember(game)
        assertEquals(game.id, caches.last()!!.id)
        assertEquals(game.id, caches.find(File(source, Caches.DATA).path).id, "The same cache again is no new one")

        Studio(game) { false }.use { studio ->
            assertEquals("done", studio.install())
            assertFalse(game.cache.exists(), "There is no map, so there is nothing to copy")
            val map = studio.map(studio.create("Town", 1, 1, "empty", 0, 0).id)
            studio.edit(map, Studio.Change(add = intArrayOf(1, 1276, 10, 2, 0, 20, 30), npcs = listOf(Npc(1, 0, 5, 6, 2))))
            map.inGame = true
            map.changes++
            val parts = java.util.concurrent.ConcurrentLinkedQueue<Pair<String, Double>>()
            val watch = Thread.ofVirtual().start { while (!Thread.interrupted()) { studio.installing?.let { parts += it.text to it.part }; try { Thread.sleep(5) } catch (_: InterruptedException) { break } } }
            assertEquals("done", studio.install())
            watch.interrupt()
            watch.join()
            assertEquals(parts.map { it.second }.sorted(), parts.map { it.second }, "It only goes on")
            assertTrue(parts.any { it.first == "Copying the cache" && it.second in 0.01..0.99 } && parts.last().second > 0.9, "${parts.toList().takeLast(3)}")
            assertEquals(null, studio.installing)
            assertEquals("done", studio.install())
            val (x, y) = map.place!!
            Cache(game.cache).use { assertEquals(listOf(Spot(1276, 10, 2, 0, 20, 30)), World(it, game.keys) { _, _ -> 0 }.read(x, y)!!.objects) }
            // Nothing in this map is locked. A key that somebody has for the square does not hide its objects.
            val keys = File(root, "keys").also { it.mkdirs() }
            File(keys, "${x shl 8 or y}.txt").writeText("1\n2\n3\n4\n")
            Cache(game.cache).use { assertEquals(1, World(it, keys) { _, _ -> 0 }.read(x, y)!!.objects.size) }
            Cache(source).use { assertEquals(null, World(it, game.keys) { _, _ -> 0 }.read(x, y)) }
            assertTrue(File(game.spawns, if (About.isVoid) "${map.id}.npc-spawns.toml" else "${x shl 8 or y}.json").exists())
        }
        assertEquals(before, state(source))
        assertFalse(File(root, "data/repository").exists(), "Nothing may go to the server")
    }

    @Test
    fun `it does not guess which of several caches is meant`(@TempDir root: File) {
        fun cache(name: String) = File(root, name).also { it.mkdirs(); File(it, Caches.DATA).writeText("x") }
        val caches = Caches(File(root, "own"), false)
        val right = cache("their/cache/cache")
        assertEquals(right.canonicalPath, caches.find(File(root, "their").path).source.path)
        val old = cache("their/cache/backup")
        val words = assertThrows(IllegalArgumentException::class.java) { caches.find(File(root, "their").path) }.message!!
        assertTrue(right.path in words && old.path in words, words)
        assertEquals(right.canonicalPath, caches.find(right.path).source.path)
    }

    @Test
    fun `what is no cache of 667 is refused`(@TempDir root: File) {
        val caches = Caches(root)
        val folder = File(root, "something").also { it.mkdirs() }
        assertThrows(IllegalArgumentException::class.java) { caches.find(folder.path) }
        assertThrows(IllegalArgumentException::class.java) { caches.find("nowhere") }
        for (name in listOf("dat2", "idx0", "idx2", "idx5", "idx255")) File(folder, "main_file_cache.$name").writeBytes(ByteArray(5200) { it.toByte() })
        val found = caches.find(folder.path)
        assertTrue("${About.revision}" in assertThrows(IllegalArgumentException::class.java) { Caches.check(found) }.message!!)
        assertEquals(1, caches.list().size)
    }

    @Test
    fun `going back to an older version can be undone`(@TempDir root: File) {
        val caches = Caches(root)
        Studio(caches.find(Game.cache.path)) { false }.use { studio ->
            val map = studio.map(studio.create("Town", 1, 1, "empty", 0, 0).id)
            studio.edit(map, Studio.Change(add = intArrayOf(1, 1276, 10, 2, 0, 20, 30)))
            studio.close(map.id)
            studio.edit(studio.map(map.id), Studio.Change(remove = intArrayOf(1)))
            studio.saveAll()
            fun copy(objects: Int) = studio.store.copies(map.id).first { studio.store.read("x", it.readBytes()).placed.size == objects }.name.removeSuffix(".map")
            studio.restore(map.id, copy(1))
            assertEquals(1, studio.map(map.id).placed.size) // the page asks for its picture at once, and that opens it
            studio.restore(map.id, copy(0))
            assertEquals(0, studio.map(map.id).placed.size)
            copy(1) // and it is there to go back again
        }
    }

    @Test
    fun `the land of the game can come beside a place of it`(@TempDir root: File) {
        val game = Caches(root).find(Game.cache.path)
        // Those of a server are found by themselves
        if (!game.keys.isDirectory) for (x in 49..52) for (y in 50..51) File(Game.keys, "${x shl 8 or y}.txt").let { if (it.exists()) it.copyTo(File(game.keys.also { keys -> keys.mkdirs() }, it.name)) }
        Studio(game) { false }.use { studio ->
            fun same(map: GameMap, x: Int, y: Int, worldX: Int, worldY: Int) {
                val real = Game.world.read(worldX, worldY)!!
                assertTrue(real.objects.size > 100)
                for (level in 0..3) for (i in 0..63) for (j in 0..63) {
                    val a = map.tiles.at(level, x * 64 + i, y * 64 + j)
                    val b = real.tiles.at(level, i, j)
                    assertEquals(real.tiles.underlay[b] to real.tiles.overlay[b], map.tiles.underlay[a] to map.tiles.overlay[a])
                }
                assertEquals(real.objects.toSet(), map.objects(x * 64, y * 64, x * 64 + 63, y * 64 + 63).map { Spot(it.id, it.shape, it.rotation, it.level, it.x - x * 64, it.y - y * 64) }.toSet())
            }
            val id = studio.create("Town", 1, 1, "copy", 50, 50).id
            assertEquals(49 to 50, studio.beside(studio.map(id), Side.WEST))
            studio.resize(id, Side.WEST, 1, 49 to 50)
            val map = studio.resize(id, Side.NORTH, 1, studio.beside(studio.map(id), Side.NORTH))
            for (x in 0..1) for (y in 0..1) same(map, x, y, 49 + x, 50 + y)
            assertEquals(51 to 50, studio.beside(map, Side.EAST))
            // New ground between them does not matter
            studio.resize(id, Side.EAST, 1)
            assertEquals(52 to 50, studio.beside(studio.map(id), Side.EAST))

            // A map from before this was kept is looked for in the world
            val old = studio.map(id)
            old.from = null
            old.tiles.overlay[70] = 5
            assertEquals(49 to 50, studio.origin(old))
            studio.close(id)
            assertEquals(listOf(49, 50), studio.map(id).from?.toList())

            val own = studio.map(studio.create("Field", 1, 1, "grass", 0, 0).id)
            assertEquals(null, studio.beside(own, Side.WEST))
            own.from = null
            assertEquals(null, studio.origin(own))
            assertThrows(IllegalArgumentException::class.java) { studio.resize(own.id, Side.WEST, 1, 199 to 250) }
            assertEquals(1, studio.map(own.id).squaresX)
        }
    }

    @Test
    fun `opening a map keeps the one from before`(@TempDir root: File) {
        Studio(Caches(root).find(Game.cache.path)) { false }.use { studio ->
            val map = studio.map(studio.create("Town", 1, 1, "empty", 0, 0).id)
            studio.edit(map, Studio.Change(add = intArrayOf(1, 1276, 10, 2, 0, 20, 30)))
            studio.begin(map.id) // as a page that is loaded again
            studio.begin(map.id)
            assertEquals(listOf(1), studio.store.copies(map.id).map { studio.store.read("x", it.readBytes()).placed.size })
            val file = studio.store.file(map.id).readBytes()
            assertTrue(assertThrows(IllegalArgumentException::class.java) { studio.import("copy", file.copyOf(file.size / 2)) }.message!!.contains("damaged"))
        }
    }

    @Test
    fun `pieces of the small map are those of the whole one, and a new sun changes all shadows`(@TempDir root: File) {
        Studio(Caches(root).find(Game.cache.path)) { false }.use { studio ->
            val map = studio.map(studio.create("Town", 1, 1, "empty", 0, 0).id)
            val changed = studio.edit(map, Studio.Change(add = intArrayOf(1, 1276, 10, 2, 0, 20, 30), tiles = (0..<64 * 64).flatMap { listOf(it, 49, 0, 0, 0, 10) }.toIntArray()))
            assertEquals(16, changed.size)
            fun image(png: ByteArray) = javax.imageio.ImageIO.read(png.inputStream())
            val whole = image(studio.plan(map, 0))
            val some = image(studio.plan(map, 0, listOf(1 to 1, 3 to 0)))
            assertEquals(listOf(256, 256, 64, 128), listOf(whole.width, whole.height, some.width, some.height))
            for (y in 0..<64) for (x in 0..<64) {
                assertEquals(whole.getRGB(64 + x, 128 + y), some.getRGB(x, y))
                assertEquals(whole.getRGB(192 + x, 192 + y), some.getRGB(x, 64 + y))
            }
            assertThrows(IllegalArgumentException::class.java) { studio.plan(map, 0, listOf(4 to 0)) }
            assertEquals(0, studio.edit(map, Studio.Change(sky = map.sky.copy(fogRange = 500))).size)
            assertEquals(16, studio.edit(map, Studio.Change(sky = map.sky.copy(sunX = 50))).size)
        }
    }

    @Test
    fun `the ways of a copy stay on the copy`(@TempDir root: File) {
        Studio(Caches(root).find(Game.cache.path)) { false }.use { studio ->
            val map = studio.map(studio.create("Town", 1, 1, "empty", 0, 0).id)
            studio.edit(map, Studio.Change(links = listOf(Link(0, 5, 6, "world", 0, 3222, 3218), Link(0, 7, 6, map.id, 1, 7, 8))))
            studio.saveAll()
            val copy = studio.import("copy", studio.store.file(map.id).readBytes())
            assertEquals(listOf("world", copy), studio.map(copy).links.map { it.map })
        }
    }
}
