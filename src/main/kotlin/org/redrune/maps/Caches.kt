package org.redrune.maps

import org.redrune.osrs.Cache
import java.awt.EventQueue
import java.awt.FileDialog
import java.awt.Frame
import java.io.File

/**
 * Where the files of the game are.
 *
 * @param source the cache that is looked at. The maps go into [cache], which is the same one for the server.
 */
class Folders private constructor(val id: String, val name: String, val source: File, val cache: File, val maps: File, val shared: File, val spawns: File, val keys: File, val work: File, val kept: File) {

    /** The game of the server */
    constructor(root: File) : this(SERVER, "My server", File(root, "data/cache"), File(root, "data/cache"), File(root, "data/custom-maps"), File(root, "data/custom-maps"), File(root, "data/repository/npc/spawns"),
        keys(root), File(root, "build/maps/cache"), File(root, "build/maps"))

    /** A cache from anywhere, with a folder of its own for everything that is made with it. Nothing is ever written to [source]. */
    constructor(root: File, id: String, name: String, source: File, own: File) : this(id, name, source, File(own, "cache"), File(own, "maps"), File(root, "data/custom-maps"), File(own, if (About.isVoid) "for Void" else "npc-spawns"),
        beside(source) ?: keys(root), File(own, "work"), File(own, "kept"))

    val isServer get() = id == SERVER

    private val copied get() = File(cache.parentFile, "copied.txt")

    private fun state() = "${source.path}\n" + files(source).joinToString("\n") { "${it.name} ${it.length()} ${it.lastModified()}" }

    /** Whether there is no copy yet of the cache as it is now */
    fun needsCopy() = !isServer && !(copied.exists() && copied.readText() == state() && files(source).all { File(cache, it.name).exists() })

    /** Makes the copy that the maps go into, unless there is one */
    fun copy(progress: Progress = Progress()) {
        if (!needsCopy()) return
        progress.say("Copying the cache")
        val files = files(source)
        val state = state()
        copied.delete()
        cache.mkdirs()
        check(cache.usableSpace > files.sumOf { it.length() } * 2) { "There is not enough room on the disk for a copy of the cache" }
        files(cache).forEach { it.delete() }
        for (file in files) progress.copy(file, File(cache, file.name))
        Store.replace(copied, state.toByteArray())
    }

    companion object {
        const val SERVER = "server"
        private const val KEYS = "data/repository/map/containersXteas/output 667"

        /** Those of the server, or a folder that someone without one can put them in */
        private fun keys(root: File) = File(root, KEYS).takeIf { it.isDirectory } ?: File(root, "keys")

        /** Those of the server that a loaded cache belongs to. They are only read there. */
        private fun beside(source: File) = source.absoluteFile.takeIf { it.endsWith("data/cache") }?.let { File(it.parentFile.parentFile, KEYS) }?.takeIf { it.isDirectory }

        fun files(folder: File) = folder.listFiles { file -> file.isFile && file.name.matches(Regex("main_file_cache\\.(dat2|idx\\d+)")) }.orEmpty().sortedBy { it.name }
    }
}

/**
 * The caches that were loaded into the editor, and the one of the server.
 *
 * @param root the folder of the server, or the one where everything is kept if there is none
 */
class Caches(val root: File, val hasServer: Boolean = true) {

    /** What makes this editor another one than that of another server or user */
    val home: File get() = if (hasServer) Folders(root).cache else root

    /** What the folder of a loaded cache has in cache.json */
    private class Info(val name: String, val path: String)

    private val folder = File(root, "data/map-caches")
    private val last = File(folder, "last.txt")

    fun list(): List<Folders> = (if (hasServer) listOf(Folders(root)) else emptyList()) + folder.listFiles { file -> file.isDirectory }.orEmpty().sortedBy { it.name }.mapNotNull(::read)

    private fun read(own: File): Folders? = try {
        File(own, "cache.json").takeIf { it.exists() }?.reader()?.use { Store.JSON.fromJson(it, Info::class.java) }?.let { Folders(root, own.name, it.name, File(it.path), own) }
    } catch (_: com.google.gson.JsonParseException) { null }

    fun get(id: String) = list().firstOrNull { it.id == id } ?: error("This cache is not known here")

    /** The one that was open the last time if it is still there, or that of the server */
    fun last(): Folders? = last.takeIf { it.exists() }?.readText()?.let { id -> list().firstOrNull { it.id == id } }?.takeIf { File(it.source, DATA).exists() } ?: if (hasServer) Folders(root) else null

    fun remember(game: Folders) { if (!game.isServer || last.exists()) Store.replace(last, game.id.toByteArray()) }

    /**
     * Finds the cache in a folder that someone chose, which can also be one around it, or a file in it.
     *
     * @return where everything of it is kept. That is not written down before [keep].
     */
    fun find(path: String): Folders {
        val given = File(path.trim().trim('"'))
        require(given.isAbsolute) { "Type the whole folder, such as D:\\caches\\my cache" }
        require(given.exists()) { "There is no folder ${given.path}" }
        val start = if (given.isFile) given.parentFile else given
        // Archives often have a folder in a folder
        fun inside(folder: File) = folder.listFiles { file -> file.isDirectory }.orEmpty().sortedBy { it.name }.take(100)
        fun isCache(folder: File) = File(folder, DATA).length() > 0
        val found = if (isCache(start)) listOf(start) else inside(start).let { near -> near + near.flatMap(::inside) }.filter(::isCache)
        require(found.isNotEmpty()) { "There is no cache in this folder. The right one has the file $DATA in it" }
        // One of them can be an old copy, and only the user knows which
        require(found.size == 1) { "There is more than one cache in this folder. Type the one that you want: " + found.take(6).joinToString(", or ") { it.path } }
        val source = found.single().canonicalFile
        list().firstOrNull { it.source.canonicalPath.equals(source.path, ignoreCase = true) }?.let { return it }
        val name = generateSequence(source) { it.parentFile }.map { it.name }.firstOrNull { it.lowercase() !in setOf("cache", "data", "") } ?: "Cache"
        val plain = name.lowercase().replace(Regex("[^a-z0-9]+"), "-").trim('-').take(40).ifEmpty { "cache" }
        val id = generateSequence(1) { it + 1 }.map { if (it == 1) plain else "$plain-$it" }.first { it != Folders.SERVER && !File(folder, it).exists() }
        return Folders(root, id, name, source, File(folder, id))
    }

    fun keep(game: Folders) {
        if (!game.isServer) Store.replace(File(File(folder, game.id), "cache.json"), Store.JSON.toJson(Info(game.name, game.source.path)).toByteArray())
    }

    companion object {
        const val DATA = "main_file_cache.dat2"

        private const val DEFAULTS = 28
        private const val WORN = 6

        /** What is read here: settings, maps, models, pictures, objects, NPCs and textures */
        private val NEEDED = listOf(2, 5, 7, 8, 16, 18, 26, DEFAULTS)

        private class NotOurs(message: String) : IllegalArgumentException(message)

        /**
         * Whether the classes of the 667 client understand a cache, and it is of the right version. They understand 634 as well: only what players wear
         * where was not in the cache yet, and that is how to tell them apart. Others have the same files, with something else in them.
         */
        fun check(game: Folders) {
            val no = "This cache cannot be read. It has to be a cache of version ${About.revision}"
            fun require(good: Boolean, words: () -> String) { if (!good) throw NotOurs(words()) }
            try {
                Cache(game.source).use { cache ->
                    require(File(game.source, "main_file_cache.idx255").exists() && NEEDED.all(cache::hasIndex)) { "$no, and parts of that are missing here" }
                    val later = WORN in cache.table(DEFAULTS).groups
                    require(later != About.isVoid) { if (later) "$no, and this one is of a later version. The map maker for 667 can open those" else "$no, and this one is of an earlier version, such as 634. There is a map maker of its own for that" }
                    Scenes(game.source, 1).use { scenes ->
                        val objects = cache.table(16).groups.entries.flatMap { (group, about) -> about.files.map { group * 256 + it } }
                        scenes.run { scene ->
                            require(scene.underlays().size > 50 && scene.overlays().size > 50 && objects.size > 10_000) { no }
                            // Settings of another version are understood wrongly or not at all
                            val odd = objects.indices.step(maxOf(1, objects.size / 1500)).count { i -> scene.objectInfo(objects[i])?.let { it.width() !in 1..60 || it.length() !in 1..60 } == true }
                            require(odd == 0) { no }
                        }
                        val world = World(cache, game.keys, Scene.hills()::applyAsInt)
                        val square = world.squares.let { all -> all.firstOrNull { it == 50 to 50 } ?: all.firstOrNull() } ?: throw NotOurs("$no, and this one has no maps")
                        scenes.run { it.chunk(world, square.first * 4 + 1, square.second * 4 + 1) }
                    }
                }
            } catch (e: NotOurs) {
                throw e
            } catch (e: Throwable) { // reading something else as settings can go wrong in any way
                println("${game.source}: $e")
                throw NotOurs(no)
            }
        }

        /** Asks for a cache in a window of Windows, since a page is not told where files are. @return null if nothing was chosen */
        fun ask(): String? {
            var chosen: String? = null
            EventQueue.invokeAndWait {
                // Windows shows it behind the browser unless it belongs to a window that is always in front
                val over = Frame(DATA).apply { isUndecorated = true; opacity = 0f; setSize(1, 1); setLocationRelativeTo(null); isAlwaysOnTop = true; isVisible = true; toFront() }
                val dialog = FileDialog(over, "Choose $DATA in the folder of the cache", FileDialog.LOAD).apply { file = DATA }
                dialog.isVisible = true
                if (dialog.file != null) chosen = File(dialog.directory, dialog.file).path
                dialog.dispose()
                over.dispose()
            }
            return chosen
        }
    }
}
