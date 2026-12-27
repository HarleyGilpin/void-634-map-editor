package org.redrune.maps

import com.jagex.core.stringtools.general.StringTools
import com.jagex.js5.Js5Archive
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.redrune.osrs.Cache
import org.redrune.osrs.ClientCache

class AreaFileTest {

    private fun of(vararg bytes: Int) = ByteArray(bytes.size) { bytes[it].toByte() }

    /** A part of 8 by 8 tiles of which only the first ones are something */
    private fun part(vararg tiles: ByteArray) = of(1, 7, 1, 9, 1, 50, 50, 7, 0) + tiles.reduce(ByteArray::plus) + ByteArray(64 - tiles.size) { (62 shl 2).toByte() }

    @Test
    fun `objects with longer numbers are given to the client with two bytes`() {
        val plain = arrayOf(of(0), of(63 shl 2, 200), of(2, 7), of(63 shl 2 or 2, 200, 7))
        // Two levels with a floor and objects, the first of them with a number that is too long for two bytes at the front
        val long = part(*plain, of(1 or 2 or 8 or 16, 5, 6, 1, 2, 0x80, 0, 0xf0, 1, 10, 0x12, 0x34, 22, 5, 0, 0, 1, 0x80, 1, 0, 0, 3))
        val short = part(*plain, of(1 or 2 or 8 or 16, 5, 6, 1, 2, 0xf0, 1, 10, 0x12, 0x34, 22, 5, 0, 0, 0))
        assertArrayEquals(short, AreaFile.read(long, true))
        assertArrayEquals(short, AreaFile.read(short, false))
        assertNull(AreaFile.read(long, false))
        assertTrue(AreaFile.isLong(sequenceOf(long)))
        assertTrue(!AreaFile.isLong(sequenceOf(short)))
    }

    @Test
    fun `all world maps of the game are understood to their end`() {
        val name = StringTools.intHashCp1252("area")
        val areas = Cache(Game.cache).use { cache ->
            val data = ClientCache.open(cache, Js5Archive.WORLDMAPDATA)
            val names = ClientCache(cache, Js5Archive.WORLDMAPDATA).index().fileNameTables
            cache.table(Js5Archive.WORLDMAPDATA).groups.keys.mapNotNull { group ->
                val file = names[group]?.find(name) ?: -1
                if (file < 0) null else data.getfile(file, group)
            }
        }
        assertTrue(areas.size > 30)
        for (area in areas) assertArrayEquals(area, AreaFile.read(area, false))
        assertEquals(false, AreaFile.isLong(areas.asSequence()))
    }
}
