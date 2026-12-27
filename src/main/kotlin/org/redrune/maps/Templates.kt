package org.redrune.maps

object Templates {
    fun fill(map: GameMap, template: String) { map.tiles.underlay.fill(1, 0, map.tiles.area) }
}
