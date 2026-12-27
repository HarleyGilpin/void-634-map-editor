package org.redrune.maps

import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.io.File
import kotlin.random.Random

class StoreTest {

    @Test
    fun `a map is the same after saving`(@TempDir folder: File) {
        val store = Store(folder, Water(setOf(112)))
        val map = store.create("Snow & ice", 1, 2)
        val random = Random(667)
        for (i in 0..<map.tiles.area * Tiles.LEVELS) { map.tiles.height[i] = (random.nextInt(2, 256)).toShort(); map.tiles.overlay[i] = random.nextInt(0, 400).toShort(); if (map.tiles.overlay[i].toInt() != 0) map.tiles.form[i] = random.nextInt(48).toByte() }
        map.add(Land.Placed(1, 60000, 22, 3, 2, 63, 127))
        map.npcs += Npc(5, 1, 2, 100, 7)
        map.lamps += Lamp(1, 10 * 128 + 64, 100 * 128 + 5, 144, 2, 4741, 6, 3, rows = listOf(5, 5, 259, 0, 5))
        map.lamps += Lamp(0, 64, 64, 300, 3, 960, Lamp.OWN, type = 9, above = true)
        map.sky = Sky(sunColour = 0x102030)
        store.save(map)
        val again = store.load(map.id)
        assertArrayEquals(map.tiles.height, again.tiles.height)
        assertArrayEquals(map.tiles.overlay, again.tiles.overlay)
        assertArrayEquals(map.tiles.form, again.tiles.form)
        assertEquals(map.placed.toList(), again.placed.toList())
        assertEquals(map.npcs, again.npcs)
        assertEquals(map.lamps, again.lamps)
        assertEquals(map.sky, again.sky)
        assertEquals("Snow & ice", store.list().single().name)
    }

    @Test
    fun `a map that comes from outside gets a name of its own`(@TempDir folder: File) {
        val store = Store(folder, Water(emptySet()))
        assertEquals("House", store.unlike(" House "))
        store.save(store.create("House", 1, 1))
        store.save(store.create("House 2", 1, 1))
        assertEquals("House 3", store.unlike("House"))
        assertEquals("My map", store.unlike(" "))
        assertTrue(store.unlike("x".repeat(80)).length <= 60)
    }

    @Test
    fun `names never lead out of the folder`(@TempDir folder: File) {
        val store = Store(folder, Water(emptySet()))
        val one = store.create("../../evil", 1, 1).also(store::save)
        val two = store.create("../../evil", 1, 1)
        assertTrue(one.id != two.id)
        assertEquals(folder.canonicalFile, store.file(one.id).canonicalFile.parentFile)
        for (id in listOf("../x", "a/b", "a\\b", "")) assertThrows(IllegalArgumentException::class.java) { store.file(id) }
        store.keepPiece("../../house", "{}".toByteArray())
        store.keepPiece("../../house", "[]".toByteArray())
        assertEquals(2, store.pieces().size)
        assertEquals("[]", store.piece(store.pieces()[1]).toString(Charsets.UTF_8))
        store.pieces().forEach(store::deletePiece)
        assertEquals(0, store.pieces().size)
        assertThrows(IllegalArgumentException::class.java) { store.piece("..") }
    }

    @Test
    fun `lists of objects are kept beside the maps`(@TempDir folder: File) {
        val store = Store(File(folder, "maps"), Water(emptySet()), File(folder, "shared"))
        assertEquals(0, store.lists().size)
        store.keepLists(listOf(Store.Objects("My castle", listOf(intArrayOf(1276, 10), intArrayOf(2213, 10)))))
        assertEquals(listOf(2213, 10), Store(File(folder, "other"), Water(emptySet()), File(folder, "shared")).lists().single().objects[1].toList())
        assertThrows(IllegalArgumentException::class.java) { store.keepLists(listOf(Store.Objects("a", emptyList()), Store.Objects("A", emptyList()))) }
        assertEquals("My castle", store.lists().single().name)
    }
}
