package org.redrune.maps

import org.junit.jupiter.api.Assumptions.assumeTrue
import org.redrune.osrs.Cache
import java.io.File

/** The files of the game that the tests read. MAP_TEST_GAME is the folder with data/cache in it. Without one those tests are left out. */
object Game {

    private val root = generateSequence(File(System.getenv("MAP_TEST_GAME") ?: "").absoluteFile) { it.parentFile }.firstOrNull { File(it, "data/cache/main_file_cache.dat2").length() > 0 }

    val cache: File get() { assumeTrue(root != null, "There is no cache"); return File(root, "data/cache") }

    val keys: File get() = File(root, "data/repository/map/containersXteas/output 667")

    val scenes by lazy { Scenes(cache, 2) }

    val world by lazy { World(Cache(cache), keys, Scene.hills()::applyAsInt) }
}
