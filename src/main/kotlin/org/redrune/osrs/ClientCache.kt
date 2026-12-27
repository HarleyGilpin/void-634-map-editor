package org.redrune.osrs

import com.jagex.core.io.Packet
import com.jagex.js5.Js5Archive
import com.jagex.js5.Js5Index
import com.jagex.js5.ResourceProvider
import com.jagex.js5.js5

/** Gives the client's own classes an index of a cache, without a server or a game window */
class ClientCache(private val cache: Cache, private val archive: Int) : ResourceProvider() {

    private val index = cache.raw(Js5Archive.ARCHIVESET, archive)!!.let { Js5Index(it, Packet.getcrc(it.size, it), null) }

    override fun requestGroup(groupId: Int) {}

    override fun completePercentage(groupId: Int) = 100

    override fun fetchgroup(groupId: Int): ByteArray? = cache.raw(archive, groupId)

    override fun index() = index

    companion object {
        @JvmStatic
        fun open(cache: Cache, archive: Int) = js5(ClientCache(cache, archive), false, 1)
    }
}
