package org.redrune.maps

import org.redrune.osrs.Cache
import java.io.Closeable
import java.io.File
import java.net.URL
import java.net.URLClassLoader
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ExecutionException
import java.util.concurrent.LinkedBlockingQueue

/**
 * Some clients at work beside each other. The client keeps its world in static fields and can only build one piece at a time, so each of
 * these has its own copy of the classes, on its own thread.
 */
class Scenes(private val folder: File, count: Int) : Closeable {

    private val tasks = LinkedBlockingQueue<Runnable>()

    @Volatile private var open = true
    @Volatile private var broken: Throwable? = null

    private val current = ThreadLocal<Scene>() // before the threads, which use it at once

    private val threads = List(count) { number -> Thread({ work(number) }, "scene-$number").apply { isDaemon = true; start() } }

    fun <T> run(task: (Scene) -> T): T {
        val result = CompletableFuture<T>()
        check(open) { "The game's files are being replaced" }
        tasks.put { try { result.complete(task(current.get() ?: throw IllegalStateException("The client cannot read this cache: $broken"))) } catch (e: Throwable) { result.completeExceptionally(e) } }
        try { return result.get() } catch (e: ExecutionException) { throw e.cause ?: e }
    }

    private fun work(number: Int) {
        Cache(folder).use { cache ->
            // The first one is asked for much before the others are ready
            if (number > 0) Thread.sleep(300L * number)
            try { current.set(Scene.open(cache, Loader())) } catch (e: Throwable) { broken = e }
            while (true) {
                val task = tasks.take()
                if (task === STOP) return
                task.run()
            }
        }
    }

    /** Waits for what is being done, and lets go of the files */
    override fun close() {
        open = false
        repeat(threads.size) { tasks.put(STOP) }
        threads.forEach { it.join() }
    }

    /** Loads the client again, but shares with it what this program gives to it */
    private class Loader : URLClassLoader(path(), Scenes::class.java.classLoader) {

        override fun loadClass(name: String, resolve: Boolean): Class<*> = synchronized(getClassLoadingLock(name)) {
            findLoadedClass(name) ?: if (isClient(name)) findClass(name) else super.loadClass(name, resolve)
        }

        /** Its classes have no package, or begin with com.jagex */
        private fun isClient(name: String) = '.' !in name || name.startsWith("com.jagex.") || name.startsWith("org.redrune.osrs.ClientCache")
    }

    private companion object {
        val STOP = Runnable {}

        fun path(): Array<URL> = System.getProperty("java.class.path").split(File.pathSeparator).filter { it.isNotEmpty() }.flatMap { entry ->
            if (entry.endsWith("*")) File(entry.dropLast(1)).listFiles { file -> file.name.endsWith(".jar") }!!.toList() else listOf(File(entry))
        }.map { it.toURI().toURL() }.toTypedArray()
    }
}
