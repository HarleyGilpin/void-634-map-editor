package org.redrune.maps

import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.redrune.osrs.Cache
import java.util.HexFormat

/** Objects and NPCs from caches with longer numbers in them */
class SettingsTest {

    private fun bytes(hex: String) = HexFormat.of().parseHex(hex.replace(" ", ""))

    private fun check(people: Boolean, long: String, short: String) {
        val read = Settings.read(bytes(long), people, true)
        assertTrue(read.whole && read.odd == 0, long)
        assertArrayEquals(bytes(short), read.bytes, long)
        // What is short already is the same after it
        val again = Settings.read(bytes(short), people, false)
        assertTrue(again.whole && again.odd == 0, short)
        assertArrayEquals(bytes(short), again.bytes, short)
    }

    @Test
    fun `objects get the short numbers`() {
        check(false, "01 01 0a 01 80 00 fa 51 0e 02 00", "01 01 0a 01 fa 51 0e 02 00") // model
        check(false, "05 01 0a 01 12 34 01 0a 01 80 00 fa 51 00", "05 01 0a 01 12 34 01 0a 01 fa 51 00") // models of two kinds
        check(false, "18 7f ff 02 41 00 00", "18 ff ff 02 41 00 00") // no animation
        check(false, "18 80 00 9c 40 00", "18 9c 40 00")
        check(false, "4d 00 01 ff ff 01 12 34 7f ff 00", "4d 00 01 ff ff 01 12 34 ff ff 00") // what it changes into
        check(false, "5c 00 01 ff ff 80 00 9c 40 00 7f ff 00", "5c 00 01 ff ff 9c 40 00 ff ff 00") // the same with one for all others
        check(false, "6a 02 80 00 9c 40 05 00 07 01 00", "6a 02 9c 40 05 00 07 01 00") // several animations
    }

    @Test
    fun `NPCs get the short numbers`() {
        check(true, "01 02 12 34 80 00 fa 51 3c 01 80 00 fa 52 0c 02 00", "01 02 12 34 fa 51 3c 01 fa 52 0c 02 00")
        check(true, "6a ff ff 00 0e 01 ff ff 00 f9 00", "6a ff ff 00 0e 01 ff ff 00 f9 00") // these were never longer
        check(true, "76 ff ff 01 3a 1e e7 00 ff ff 00", "76 ff ff 01 3a 1e e7 00 ff ff 00")
    }

    @Test
    fun `a high number gets another`() {
        val read = Settings.read(bytes("01 02 80 01 00 0f 12 34 00"), true, true) { if (it == 65551) 0 else 1 }
        assertEquals(listOf(65551, 0x1234), read.models)
        assertArrayEquals(bytes("01 02 00 00 00 01 00"), read.bytes)
    }

    @Test
    fun `it finds out which numbers a cache has`() {
        assertTrue(Settings.isLong(listOf(listOf(bytes("01 01 80 00 fa 51 00"), bytes("0c 02 00"))), true))
        assertFalse(Settings.isLong(listOf(listOf(bytes("01 01 fa 51 00"), bytes("0c 02 00"))), true))
        Cache(Game.cache).use { cache ->
            for ((index, people) in listOf(16 to false, 18 to true)) {
                val all = cache.table(index).groups.keys.map { cache.files(index, it).values.toList() }
                assertFalse(Settings.isLong(all, people))
                for (data in all.flatten()) assertTrue(Settings.read(data, people, false).let { it.whole && it.odd == 0 && it.bytes.contentEquals(data) })
            }
        }
    }

    @Test
    fun `files are the same after they were joined`() {
        for (files in listOf(listOf("01 02 03"), listOf("01", "", "02 03 04 05", "06 07"))) {
            val data = files.map(::bytes)
            assertEquals(data.map { it.toList() }, Settings.split(Settings.join(data), data.size).map { it.toList() })
        }
    }
}
