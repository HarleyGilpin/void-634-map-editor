package org.redrune.maps

import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer

/**
 * The settings of an object or an NPC, code by code as the client reads them (LocType.decode and NPCType.decode). Later versions of the game store the
 * numbers of models with two bytes or with four, so that there can be more than 65536, and those of the animations of objects, and of what objects change
 * into, as well. Some caches of 667 have that too. The client only knows two bytes there, so it is given these.
 */
class Settings private constructor(private val data: ByteArray, private val long: Boolean) {

    /**
     * @property bytes the same with two bytes for each number
     * @property whole whether it ended where it should, so that nothing in it was understood wrongly
     * @property odd how many codes the client does not know. It skips them.
     */
    class Read(val bytes: ByteArray, val whole: Boolean, val odd: Int, val models: List<Int>)

    private val out = ByteArrayOutputStream(data.size)
    private val models = ArrayList<Int>()
    private var at = 0
    private var odd = 0

    /** Gives each model the number that the client knows it by */
    private var known: (Int) -> Int = { it }

    private fun byte() = (data[at++].toInt() and 0xff).also(out::write)

    private fun skip(bytes: Int) = repeat(bytes) { byte() }

    private fun text() { while (byte() != 0) Unit }

    /** A number that can be longer */
    private fun number(): Int {
        fun next() = data[at++].toInt() and 0xff
        val first = next()
        return when {
            !long -> first shl 8 or next()
            first < 128 -> (first shl 8 or next()).let { if (it == NONE) 0xffff else it }
            else -> first and 127 shl 24 or (next() shl 16) or (next() shl 8) or next()
        }
    }

    private fun short(value: Int) {
        out.write(value shr 8)
        out.write(value)
    }

    /** An animation or an object. Of these there are never more than two bytes can say. */
    private fun id() = short(number().also { if (it > 0xffff) odd++ })

    private fun model() {
        val number = number()
        if (number != 0xffff) models += number
        short(if (number == 0xffff) number else known(number))
    }

    private fun params() = repeat(byte()) {
        val text = byte() == 1
        skip(3)
        if (text) text() else skip(4)
    }

    private fun changes(withDefault: Boolean, one: () -> Unit) {
        skip(4)
        if (withDefault) one()
        repeat(byte() + 1) { one() }
    }

    private fun shapes() = repeat(byte()) {
        byte()
        repeat(byte()) { model() }
    }

    private fun thing(code: Int) {
        when (code) {
            1 -> shapes()
            5 -> { shapes(); shapes() }
            2, in 30..34, in 150..154 -> text()
            24 -> id()
            14, 15, 19, 28, 29, 39, 69, 75, 81, 101, 104, 178 -> skip(1)
            65, 66, 67, 70, 71, 72, 93, 95, 102, 107, 164, 165, 166, 167 -> skip(2)
            78, 99, 100 -> skip(3)
            162, 163, 173 -> skip(4)
            40, 41 -> skip(byte() * 4)
            42 -> skip(byte())
            77 -> changes(false, ::id)
            92 -> changes(true, ::id)
            79 -> { skip(5); skip(byte() * 2) }
            106 -> repeat(byte()) { id(); byte() }
            160 -> skip(byte() * 2)
            170, 171 -> if (byte() > 127) byte()
            249 -> params()
            17, 18, 21, 22, 23, 27, 62, 64, 73, 74, 82, 88, 89, 91, 94, 97, 98, 103, 105, 168, 169, 177, 250 -> Unit
            else -> odd++
        }
    }

    private fun person(code: Int) {
        when (code) {
            1, 60 -> repeat(byte()) { model() }
            2, in 30..34, in 150..154 -> text()
            12, 100, 101, 119, 125, 128, 140, 163, 165, 168 -> skip(1)
            95, 97, 98, 102, 103, 114, 122, 123, 127, 137, 138, 139, 142 -> skip(2)
            135, 136 -> skip(3)
            113, 155, 164 -> skip(4)
            134 -> skip(9)
            40, 41 -> skip(byte() * 4)
            42 -> skip(byte())
            // These have two bytes in each version
            106 -> changes(false) { skip(2) }
            118 -> changes(true) { skip(2) }
            121 -> repeat(byte()) { skip(4) }
            160 -> skip(byte() * 2)
            249 -> params()
            93, 99, 107, 109, 111, 141, 143, 158, 159, 162, 250 -> Unit
            else -> odd++
        }
    }

    private fun read(code: (Int) -> Unit): Read {
        val whole = try {
            while (true) code(byte().also { if (it == 0) break })
            at == data.size
        } catch (_: IndexOutOfBoundsException) { false }
        return Read(out.toByteArray(), whole, odd, models)
    }

    companion object {
        /** Stands for none where two bytes are enough */
        private const val NONE = 32767

        /** Says to the client that the models of this one are those of another list, see js5.osrs */
        const val OTHER_MODELS = 250

        fun read(data: ByteArray, people: Boolean, long: Boolean, known: (Int) -> Int = { it }) = Settings(data, long).run { this.known = known; read(if (people) ::person else ::thing) }

        /**
         * Finds out which numbers a cache has.
         *
         * @param groups some of its settings, as many as it takes to be sure
         * @return whether they are longer. If neither fits it is another game, and [Caches.check] says so.
         */
        fun isLong(groups: List<List<ByteArray>>, people: Boolean): Boolean {
            fun good(long: Boolean) = groups.sumOf { files -> files.count { data -> read(data, people, long).let { it.whole && it.odd == 0 } } }
            return good(true) > good(false)
        }

        /** The files that are one after the other in a group */
        fun split(group: ByteArray, count: Int): List<ByteArray> {
            if (count == 1) return listOf(group)
            val parts = group.last().toInt() and 0xff
            val sizes = ByteBuffer.wrap(group, group.size - 1 - parts * count * 4, parts * count * 4)
            val files = List(count) { ByteArrayOutputStream() }
            var at = 0
            repeat(parts) {
                var size = 0
                for (file in files) {
                    size += sizes.int
                    file.write(group, at, size)
                    at += size
                }
            }
            return files.map { it.toByteArray() }
        }

        /** The other way around of [split] */
        fun join(files: List<ByteArray>): ByteArray {
            if (files.size == 1) return files[0]
            val all = ByteBuffer.allocate(files.sumOf { it.size } + files.size * 4 + 1)
            files.forEach(all::put)
            files.forEachIndexed { i, file -> all.putInt(file.size - if (i == 0) 0 else files[i - 1].size) }
            return all.put(1).array()
        }
    }
}
