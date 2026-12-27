package org.redrune.maps

import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream

/** How far something is that takes a while, measured by what was really done of it. The page shows it. */
class Progress {

    @Volatile var text = ""
        private set

    @Volatile private var all = 1L
    @Volatile private var done = 0L

    val part get() = (done.toDouble() / all).coerceIn(0.0, 1.0)

    fun begin(all: Long) { this.all = maxOf(1, all); done = 0 }

    fun say(text: String) { this.text = text }

    fun did(much: Long) { done += much }

    /** Copies a file over another one. Each byte of it counts. */
    fun copy(from: File, to: File) = FileInputStream(from).use { input ->
        FileOutputStream(to).use { out ->
            val piece = ByteArray(PIECE)
            while (true) {
                val size = input.read(piece)
                if (size < 0) break
                out.write(piece, 0, size)
                did(size.toLong())
            }
        }
    }

    private companion object { const val PIECE = 4 shl 20 }
}
