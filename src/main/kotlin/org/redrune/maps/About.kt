package org.redrune.maps

import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.OutputStream
import java.io.PrintStream
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

/** What this program is, and what happened in it */
object About {

    private val made by lazy { javaClass.getResource("/version.txt")!!.readText().trim().split(' ') }

    /** The one in build.gradle.kts. What is new in each is in guide.js. */
    val version get() = made[0]

    /** The version of the game that it is for. There is a program for each, made of the same code: gradlew -Prevision=634. */
    val revision by lazy { made[1].toInt() }

    const val USUAL = 667

    /** Made for the server Void, which has the game of 634 */
    val isVoid get() = revision == 634

    val name get() = if (revision == USUAL) "Map maker" else "Map maker $revision"

    private const val LINES = 400
    private val lines = ArrayDeque<String>()
    private val time = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss")

    fun log(): List<String> = synchronized(lines) { lines.toList() }

    /** Remembers everything that the program says from now on, in [file] too if there is one: a program without a window has no other place for it */
    fun remember(file: File?) {
        val out = file?.let { FileOutputStream(it).buffered() }
        fun both(first: PrintStream) = PrintStream(object : OutputStream() {
            private val line = ByteArrayOutputStream()

            @Synchronized
            override fun write(byte: Int) {
                first.write(byte)
                if (byte != '\n'.code) return line.write(byte)
                val text = "${LocalDateTime.now().format(time)} ${line.toString(Charsets.UTF_8).trimEnd()}"
                line.reset()
                synchronized(lines) {
                    lines += text
                    if (lines.size > LINES) lines.removeFirst()
                    if (out != null) { out.write((text + System.lineSeparator()).toByteArray()); out.flush() }
                }
            }

            override fun flush() = first.flush()
        }, true, Charsets.UTF_8)
        System.setOut(both(System.out))
        System.setErr(both(System.err))
    }

    /** Without the name of who uses the computer, which is in the names of folders */
    fun private(text: String): String {
        val home = System.getProperty("user.home").orEmpty()
        val name = System.getProperty("user.name").orEmpty()
        return listOf(home, home.replace('\\', '/')).filter { it.length > 3 }.fold(text) { all, one -> all.replace(one, "(home)", ignoreCase = true) }
            .let { if (name.length > 2) it.replace(Regex("(?<![A-Za-z0-9])${Regex.escape(name)}(?![A-Za-z0-9])", RegexOption.IGNORE_CASE), "(user)") else it }
    }

    /**
     * What is needed to find out what went wrong, in one file.
     *
     * @param words what the user wrote about it
     * @param page what went wrong in the page, and what shows it
     * @param map a map to have a look at, by its name
     */
    fun report(words: String, page: List<String>, cache: String?, map: Pair<String, ByteArray>?): ByteArray {
        val runtime = Runtime.getRuntime()
        val text = buildString {
            appendLine("$name $version, for revision $revision").appendLine(LocalDateTime.now().format(time)).appendLine()
            appendLine("What went wrong").appendLine(words.ifBlank { "(nothing was written)" }).appendLine()
            appendLine("Cache: ${cache ?: "none"}")
            appendLine("System: ${System.getProperty("os.name")} ${System.getProperty("os.version")}, Java ${System.getProperty("java.version")}, ${runtime.availableProcessors()} processors")
            appendLine("Memory: ${(runtime.totalMemory() - runtime.freeMemory()) shr 20} of ${runtime.maxMemory() shr 20} MB used").appendLine()
            appendLine("The page").appendLine(page.joinToString("\n").ifEmpty { "(nothing)" }).appendLine()
            appendLine("The program").appendLine(log().joinToString("\n").ifEmpty { "(nothing)" })
        }
        val out = ByteArrayOutputStream()
        ZipOutputStream(out).use { zip ->
            zip.putNextEntry(ZipEntry("report.txt"))
            zip.write(private(text).lines().joinToString("\r\n").toByteArray())
            if (map != null) { zip.putNextEntry(ZipEntry(map.first)); zip.write(map.second) }
        }
        return out.toByteArray()
    }
}
