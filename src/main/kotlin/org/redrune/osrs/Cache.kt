package org.redrune.osrs

import org.apache.commons.compress.compressors.bzip2.BZip2CompressorInputStream
import java.io.Closeable
import java.io.File
import java.io.RandomAccessFile
import java.io.SequenceInputStream
import java.nio.ByteBuffer
import java.util.zip.GZIPInputStream

/**
 * Reads a cache of either game. It opens the files for reading only, so a source cache can never be changed.
 */
class Cache(val folder: File) : Closeable {

    private val data = RandomAccessFile(File(folder, "main_file_cache.dat2"), "r")

    private val indexes = HashMap<Int, RandomAccessFile>()

    private val tables = HashMap<Int, Table>()

    private fun index(id: Int) = indexes.getOrPut(id) { RandomAccessFile(File(folder, "main_file_cache.idx$id"), "r") }

    /** How many groups an index has room for */
    fun size(index: Int) = (index(index).length() / 6).toInt()

    fun hasIndex(index: Int) = File(folder, "main_file_cache.idx$index").exists() && index < size(META) && raw(META, index) != null

    fun table(index: Int) = tables.getOrPut(index) { Table.read(unpack(raw(META, index) ?: error("Index $index has no table"))) }

    /** The group exactly as it is stored */
    fun raw(index: Int, group: Int): ByteArray? {
        val entries = index(index)
        if (group < 0 || (group + 1) * 6L > entries.length()) return null
        entries.seek(group * 6L)
        val entry = ByteArray(6).also(entries::readFully)
        val size = u24(entry, 0)
        var sector = u24(entry, 3)
        if (size == 0 || sector == 0) return null
        val out = ByteArray(size)
        val header = if (group > 65535) 10 else 8
        val block = ByteArray(520)
        var position = 0
        var chunk = 0
        while (position < size) {
            val length = minOf(520 - header, size - position)
            data.seek(sector * 520L)
            data.readFully(block, 0, header + length)
            val head = ByteBuffer.wrap(block)
            val owner = if (group > 65535) head.int else head.short.toInt() and 0xffff
            val number = head.short.toInt() and 0xffff
            val next = u24(block, header - 4)
            val from = block[header - 1].toInt() and 0xff
            check(owner == group && number == chunk && from == index) { "Index $index group $group is damaged at sector $sector" }
            System.arraycopy(block, header, out, position, length)
            position += length
            sector = next
            chunk++
        }
        return out
    }

    fun group(index: Int, group: Int): ByteArray? = raw(index, group)?.let(::unpack)

    /** The files of a group by their id */
    fun files(index: Int, group: Int): Map<Int, ByteArray> {
        val entry = table(index).groups[group] ?: return emptyMap()
        val data = group(index, group) ?: error("Index $index group $group is missing")
        val ids = entry.files
        if (ids.size == 1) return mapOf(ids[0] to data)
        val chunks = data.last().toInt() and 0xff
        val sizes = ByteBuffer.wrap(data, data.size - 1 - chunks * ids.size * 4, chunks * ids.size * 4)
        val files = Array(ids.size) { java.io.ByteArrayOutputStream() }
        var position = 0
        repeat(chunks) {
            var size = 0
            for (file in files) {
                size += sizes.int
                file.write(data, position, size)
                position += size
            }
        }
        return ids.indices.associate { ids[it] to files[it].toByteArray() }
    }

    override fun close() {
        data.close()
        indexes.values.forEach(Closeable::close)
    }

    companion object {
        const val META = 255

        private fun u24(bytes: ByteArray, at: Int) =
            (bytes[at].toInt() and 0xff shl 16) or (bytes[at + 1].toInt() and 0xff shl 8) or (bytes[at + 2].toInt() and 0xff)

        fun unpack(container: ByteArray): ByteArray {
            val head = ByteBuffer.wrap(container)
            val compression = head.get().toInt()
            val length = head.int
            if (compression == 0) return container.copyOfRange(5, 5 + length)
            val size = head.int
            val packed = container.inputStream(9, length)
            val stream = when (compression) {
                1 -> BZip2CompressorInputStream(SequenceInputStream("BZh1".byteInputStream(), packed))
                2 -> GZIPInputStream(packed)
                else -> error("Unknown compression $compression")
            }
            return stream.use { it.readBytes() }.also { check(it.size == size) }
        }
    }
}

/** The list of groups and files in one index */
class Table(val format: Int, val revision: Int, val flags: Int, val groups: LinkedHashMap<Int, Group>) {

    class Group(val name: Int, val crc: Int, val whirlpool: ByteArray?, val version: Int, val files: IntArray, val fileNames: IntArray?)

    fun highest() = groups.keys.maxOrNull() ?: -1

    companion object {
        fun read(data: ByteArray): Table {
            val input = ByteBuffer.wrap(data)
            fun u8() = input.get().toInt() and 0xff
            fun u16() = input.short.toInt() and 0xffff
            val format = u8()
            check(format in 5..7) { "Unknown table format $format" }
            fun id() = if (format < 7) u16() else if (input.get(input.position()) < 0) input.int and 0x7fffffff else u16()
            val revision = if (format >= 6) input.int else 0
            val flags = u8()
            check(flags and 0xf.inv() == 0) { "Unknown table flags $flags" }
            var last = 0
            val ids = IntArray(id()) { last += id(); last }
            val names = if (flags and 1 != 0) IntArray(ids.size) { input.int } else null
            val crcs = IntArray(ids.size) { input.int }
            if (flags and 8 != 0) repeat(ids.size) { input.int }
            val hashes = if (flags and 2 != 0) Array(ids.size) { ByteArray(64).also(input::get) } else null
            if (flags and 4 != 0) repeat(ids.size * 2) { input.int }
            val versions = IntArray(ids.size) { input.int }
            val counts = IntArray(ids.size) { id() }
            val files = Array(ids.size) { group ->
                var file = 0
                IntArray(counts[group]) { file += id(); file }
            }
            val fileNames = if (flags and 1 != 0) Array(ids.size) { group -> IntArray(counts[group]) { input.int } } else null
            check(!input.hasRemaining()) { "${input.remaining()} bytes left in the table" }
            return Table(format, revision, flags, ids.indices.associateTo(LinkedHashMap()) {
                ids[it] to Group(names?.get(it) ?: 0, crcs[it], hashes?.get(it), versions[it], files[it], fileNames?.get(it))
            })
        }
    }
}
