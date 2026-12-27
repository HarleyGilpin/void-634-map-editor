package org.redrune.maps

import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.redrune.osrs.Cache
import java.io.File
import java.nio.file.Files
import java.nio.file.StandardCopyOption

/** Puts a map into a copy of the game, changes it and takes it out again. What the game had has to stay as it is all the time. */
class InstallTest {

    private fun newCache(game: Folders) {
        game.cache.mkdirs()
        for (file in Game.cache.listFiles { file -> file.name.startsWith("main_file_cache.") }!!) Files.copy(file.toPath(), File(game.cache, file.name).toPath(), StandardCopyOption.REPLACE_EXISTING)
    }

    @Test
    fun `a map goes into the game and out again without a trace`(@TempDir root: File) {
        val game = Folders(root)
        newCache(game)
        val table = Cache(Game.cache).use { it.table(World.MAPS) }
        var serverRuns = true
        Studio(game) { serverRuns }.use { studio ->
            val id = studio.create("My town!", 2, 1, "empty", 0, 0).id
            val map = studio.map(id)
            val tile = map.tiles.at(0, 70, 10)
            studio.edit(map, Studio.Change(
                tiles = intArrayOf(tile, 49, 112, 0, 1, 40), add = intArrayOf(1, 1276, 10, 2, 0, 80, 20, 2, 1747, 10, 1, 0, 5, 6),
                npcs = listOf(Npc(1, 0, 100, 30, 2), Npc(1, 0, 100, 30, 4), Npc(1, 1, 100, 30, 2), Npc(4_000_000, 0, 101, 30, 2)), start = intArrayOf(0, 60, 12), sky = Sky(fogRange = 700), lamps = listOf(Lamp(0, 70 * 128 + 64, 20 * 128 + 64, 144, 3, 4741, 6), Lamp(1, 5 * 128, 6 * 128, 200, 1, 960)),
                links = listOf(Link(0, 5, 6, "world", 0, 3222, 3218), Link(0, 80, 20, id, 1, 7, 8))))
            map.inGame = true
            map.changes++

            val before = sizes(game)
            assertEquals("waiting", studio.install())
            assertEquals(before, sizes(game), "Nothing may change while the server runs")

            serverRuns = false
            assertEquals("done", studio.install())
            val place = map.place!!
            sameAsBefore(game, table)
            Cache(game.cache).use { cache ->
                val world = World(cache, game.keys, Scene.hills()::applyAsInt)
                val east = world.read(place[0] + 1, place[1])!!
                val at = east.tiles.at(0, 6, 10)
                assertEquals(listOf(49, 112, 1, 40), listOf(east.tiles.underlay[at].toInt(), east.tiles.overlay[at].toInt(), east.tiles.flags[at].toInt(), east.tiles.height[at].toInt()))
                assertEquals(listOf(Spot(1276, 10, 2, 0, 16, 20)), east.objects)
                assertEquals(700, Sky.read(east.rest).fogRange)
                assertEquals(listOf(Lamp(0, 6 * 128 + 64, 20 * 128 + 64, 144, 3, 4741, 6)), Rest.read(east.rest).lamps)
                assertTrue(east.bed != null, "There is water, so there has to be a bed")
            }
            val spawns = File(game.spawns, if (About.isVoid) "$id.npc-spawns.toml" else "${place[0] + 1 shl 8 or place[1]}.json")
            assertTrue((if (About.isVoid) "{ id = \"man\", x = ${place[0] * 64 + 100}, y = ${place[1] * 64 + 30}, direction = \"EAST\" }," else "\"npcId\": 1") in spawns.readText() && "EAST" in spawns.readText(), spawns.readText())
            // The server would not start with the one that stands there twice, or with the one that does not exist
            assertEquals(2, spawns.readText().split(if (About.isVoid) "id =" else "npcId").size - 1)
            if (About.isVoid) assertTrue("tile = { x = ${place[0] * 64 + 5}, y = ${place[1] * 64 + 6} }\nto = { x = 3222, y = 3218 }" in File(game.spawns, "$id.teles.toml").readText())
            assertEquals(4, map.npcs.size, "The map keeps them")
            val there = Installer(game, studio.store).installed().maps.single()
            assertArrayEquals(intArrayOf(place[0] * 64 + 60, place[1] * 64 + 12, 0), there.start)
            assertArrayEquals(intArrayOf(3222, 3218, 0), there.links[0].to)
            assertArrayEquals(intArrayOf(place[0] * 64 + 7, place[1] * 64 + 8, 1), there.links[1].to)

            // The same again does nothing, and a change does not make the files grow each time
            val first = sizes(game)
            assertEquals("done", studio.install())
            assertEquals(first, sizes(game))
            repeat(3) { i ->
                studio.edit(map, Studio.Change(tiles = intArrayOf(tile, 49, 0, 0, 0, 50 + i)))
                studio.install()
            }
            assertTrue(File(game.cache, DATA).length() <= first.getValue(DATA) + 20_000)
            assertArrayEquals(place, map.place, "It stays where it is")
            sameAsBefore(game, table)

            map.inGame = false
            map.changes++
            assertEquals("done", studio.install())
            sameAsBefore(game, table)
            Cache(game.cache).use { assertEquals(table.groups.size, it.table(World.MAPS).groups.size) }
            assertFalse(spawns.exists())
            assertEquals(1, studio.store.list().size, "The map itself is still in the editor")
        }

        // An OSRS import makes the cache anew, without the maps. They go in again, as start.ps1 asks for before the server starts.
        Studio(game) { false }.use { studio ->
            val map = studio.map(studio.store.list().single().id)
            map.inGame = true
            map.changes++
            studio.install()
        }
        newCache(game)
        Studio(game) { false }.use { assertEquals("done", it.install()) }
        sameAsBefore(game, table)
        Cache(game.cache).use { assertTrue(it.table(World.MAPS).groups.size > table.groups.size) }
    }

    private fun sizes(game: Folders) = game.cache.listFiles()!!.associate { it.name to it.length() }

    private fun sameAsBefore(game: Folders, table: org.redrune.osrs.Table) = Cache(Game.cache).use { old ->
        Cache(game.cache).use { new ->
            val now = new.table(World.MAPS).groups
            for ((id, group) in table.groups) {
                assertEquals(group.name, now[id]?.name)
                assertArrayEquals(old.raw(World.MAPS, id), new.raw(World.MAPS, id)) { "Part $id of the maps was changed" }
            }
        }
    }

    private companion object {
        const val DATA = "main_file_cache.dat2"
    }
}
