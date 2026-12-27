package org.redrune.maps;

import java.util.List;

/** A piece of world to draw or to copy from: one of the owner's own maps, or the world of the game. Tiles count from its south west corner. */
public interface Land {

    /** The tile of the world that x 0 and y 0 are at */
    int worldX();

    int worldY();

    /** The id of the floor and one more, or 0 */
    int underlay(int level, int x, int y);

    int overlay(int level, int x, int y);

    /** The form of the overlay, from 0 to 11 */
    int shape(int level, int x, int y);

    int rotation(int level, int x, int y);

    /** 1 blocks, 2 is a bridge, 4 is under a roof */
    int flags(int level, int x, int y);

    /** The height of the south west corner of a tile in the units of the client, of which 512 are a tile. Higher is less. */
    int height(int level, int x, int y);

    /** The objects that stand from one tile to another, both included */
    List<Placed> objects(int fromX, int fromY, int toX, int toY);

    /** The ground under the water, or null if there is none near these tiles */
    Bed bed(int fromX, int fromY, int toX, int toY);

    /** Where the light of the sun goes near a tile, as east, up as less, and north. What is -50, -60, -50 in the client by itself. Null for no shadows. */
    default int[] sun(int x, int y) {
        return new int[] {-50, -60, -50};
    }

    /** An object. The number is only for this program, to know it again. */
    record Placed(int number, int id, int shape, int rotation, int level, int x, int y) {
    }

    /** The ground under the water. Its depths are counted down from the ground above, in the units of the client. */
    interface Bed {

        int underlay(int x, int y);

        int overlay(int x, int y);

        int shape(int x, int y);

        int rotation(int x, int y);

        int depth(int x, int y);
    }
}
