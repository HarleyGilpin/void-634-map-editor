import com.jagex.js5.Js5Archive
import com.jagex.js5.js5
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.redrune.maps.Settings
import org.redrune.osrs.Cache
import org.redrune.osrs.ClientCache
import java.io.File
import java.nio.ByteBuffer

/** What the client gets from a cache with longer numbers in it. It has no package, as the client's other classes here. */
class ClientSettingsTest {

    /** A cache with only this in it: for each index the groups, and in each of them the files from 0 on */
    private fun cache(folder: File, content: Map<Int, Map<Int, List<ByteArray>>>): Cache {
        var data = ByteArray(520)
        fun put(index: Int, group: Int, bytes: ByteArray) {
            val packed = ByteBuffer.allocate(bytes.size + 5).put(0).putInt(bytes.size).put(bytes).array()
            val sector = data.size / 520
            val head = if (group > 65535) 10 else 8
            val pieces = packed.toList().chunked(520 - head)
            pieces.forEachIndexed { i, piece ->
                val block = ByteBuffer.allocate(520)
                if (group > 65535) block.putInt(group) else block.putShort(group.toShort())
                block.putShort(i.toShort()).putInt((if (i + 1 < pieces.size) sector + i + 1 else 0) shl 8 or index).put(piece.toByteArray())
                data += block.array()
            }
            val entries = File(folder, "main_file_cache.idx$index")
            val old = if (entries.exists()) entries.readBytes() else ByteArray(0)
            entries.writeBytes(ByteBuffer.wrap(old.copyOf(maxOf(old.size, group * 6 + 6))).also { it.putShort(group * 6, (packed.size shr 8).toShort()); it.put(group * 6 + 2, packed.size.toByte()); it.putShort(group * 6 + 3, (sector shr 8).toShort()); it.put(group * 6 + 5, sector.toByte()) }.array())
        }
        for ((index, groups) in content) {
            val table = ByteBuffer.allocate(5000).put(7).putInt(1).put(0)
            fun number(value: Int) { if (value < 32768) table.putShort(value.toShort()) else table.putInt(value or Int.MIN_VALUE) }
            number(groups.size)
            var last = 0
            for (id in groups.keys) { number(id - last); last = id }
            repeat(groups.size * 2) { table.putInt(0) }
            groups.values.forEach { number(it.size) }
            groups.values.forEach { files -> files.indices.forEach { number(if (it == 0) 0 else 1) } }
            put(Cache.META, index, table.array().copyOf(table.position()))
            for ((id, files) in groups) put(index, id, Settings.join(files))
        }
        File(folder, "main_file_cache.dat2").writeBytes(data)
        return Cache(folder)
    }

    private fun of(vararg bytes: Int) = ByteArray(bytes.size) { bytes[it].toByte() }

    @Test
    fun `the client can read NPCs with longer numbers`(@TempDir folder: File) {
        val low = ByteArray(700) { it.toByte() }
        val high = ByteArray(900) { (it * 7).toByte() }
        cache(folder, mapOf(
            Js5Archive.MODELS to mapOf(5 to listOf(low), 40000 to listOf(low), 65551 to listOf(high)),
            Js5Archive.CONFIG_NPC to mapOf(0 to listOf(of(1, 1, 0x80, 0, 0x9c, 0x40, 0), of(1, 2, 0x80, 1, 0, 0x0f, 0, 5, 12, 2, 0), of(12, 1, 0))),
        )).use { cache ->
            val models = ClientCache.open(cache, Js5Archive.MODELS)
            val more = ClientSettings.More(cache)
            val npcs = ClientSettings.open(cache, Js5Archive.CONFIG_NPC, models, more)
            assertArrayEquals(of(1, 1, 0x9c, 0x40, 0), npcs.getfile(0, 0))
            assertArrayEquals(of(12, 1, 0), npcs.getfile(2, 0))

            // One with a number that is too high gets all of its models from the second list
            assertArrayEquals(of(Settings.OTHER_MODELS, 1, 2, 0, 0, 0, 1, 12, 2, 0), npcs.getfile(1, 0))
            assertArrayEquals(high, models.getfile(0, js5.OSRS_MODELS))
            assertArrayEquals(low, models.getfile(0, js5.OSRS_MODELS + 1))
            assertArrayEquals(low, models.getfile(0, 40000))
            assertEquals(listOf(65551, 5, 40000), listOf(js5.OSRS_MODELS, js5.OSRS_MODELS + 1, 40000).map(more::model))
        }
    }

    @Test
    fun `a cache of the usual kind is given as it is`(@TempDir folder: File) {
        val npc = of(1, 1, 0x9c, 0x40, 12, 2, 0)
        cache(folder, mapOf(Js5Archive.MODELS to mapOf(40000 to listOf(of(1))), Js5Archive.CONFIG_NPC to mapOf(0 to listOf(npc, of(12, 1, 0))))).use { cache ->
            val models = ClientCache.open(cache, Js5Archive.MODELS)
            assertArrayEquals(npc, ClientSettings.open(cache, Js5Archive.CONFIG_NPC, models, ClientSettings.More(cache)).getfile(0, 0))
            assertNull(models.osrs)
        }
    }
}
