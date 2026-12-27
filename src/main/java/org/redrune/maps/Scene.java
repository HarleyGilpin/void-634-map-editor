package org.redrune.maps;

import java.lang.invoke.MethodHandle;
import java.lang.invoke.MethodHandles;
import java.util.function.IntBinaryOperator;
import org.redrune.osrs.Cache;

import java.util.List;

/**
 * What the classes of the client do for the editor. Those are in the default package, which nothing here can import, so the one that uses
 * them is found by its name. The client keeps its world in static fields: only one thread may use this.
 */
public interface Scene {

    /** How many tiles across a piece of a map is that is drawn at once */
    int CHUNK = 16;

    /** @param loader where the client comes from. Each one has a client of its own, so that several can work at once. */
    static Scene open(Cache cache, ClassLoader loader) {
        try {
            return (Scene) Class.forName("ClientScene", true, loader).getConstructor(Cache.class).newInstance(cache);
        } catch (ReflectiveOperationException e) {
            throw new IllegalStateException("The client could not be used: " + (e.getCause() == null ? e : e.getCause()), e);
        }
    }

    /**
     * The height in steps that the client makes up for a tile of the world that has none. This is only arithmetic: it needs no client, and
     * so nobody has to wait for one while holding on to the world.
     */
    static IntBinaryOperator hills() {
        try {
            MethodHandle height = MethodHandles.publicLookup().unreflect(Class.forName("Static144").getMethod("generateHeight", int.class, int.class));
            return (x, y) -> {
                try {
                    return (int) height.invokeExact(x + 932731, y + 556238);
                } catch (Throwable e) {
                    throw new IllegalStateException(e);
                }
            };
        } catch (ReflectiveOperationException e) {
            throw new IllegalStateException("The client could not be used: " + e, e);
        }
    }

    /** A piece of a map as triangles, see ClientScene for the format */
    byte[] chunk(Land land, int chunkX, int chunkY);

    /** One object on level ground, with tile 0, 0 as the one it stands on */
    byte[] object(int id, int shape, int rotation);

    /** One NPC as it stands, looking south */
    byte[] npc(int id);

    /** What a figure does */
    int STAND = 0, WALK = 1, RUN = 2;

    /**
     * One NPC in all the poses of a movement of the game.
     *
     * @param stance the number of the movements that it uses, or -1 for its own
     */
    byte[] npcPoses(int id, int stance, int way);

    /**
     * An object in all the poses of its animation, as it is placed by a chunk.
     *
     * The format, with the lowest byte first and four bytes for each number: how many poses there are, how many cycles of 20 milliseconds there
     * are from one to the next and in all of them together, and 1 if each such object begins at another moment. Then the length of each pose
     * and the pose. There are none if it does not move.
     */
    byte[] objectPoses(int id, int shape, int rotation);

    ObjectInfo objectInfo(int id);

    /** All that the cache says of an object, as the client reads it: a name and what it is */
    List<String[]> objectValues(int id);

    NpcInfo npcInfo(int id);

    List<Floor> underlays();

    List<Floor> overlays();

    /** What the world map writes for one of its elements, or null if that has only a picture */
    String placeName(int element);

    /**
     * A piece of a map as the client draws it on the small map in the corner: the floors, the walls, and little pictures of trees and rocks.
     *
     * @param level the floor that the player stands on
     * @return 4 by 4 dots for each tile, from the north west, in red, green and blue
     */
    int[] plan(Land land, int chunkX, int chunkY, int level);

    /** The maps of the world map window, or none if the cache has no such thing */
    List<WorldArea> worldAreas();

    /** The names that are written on one of those */
    List<WorldName> worldNames(int area);

    /**
     * A piece of a map of the world map window, as the client draws it there.
     *
     * @param x the tile in the south west, as the map counts them
     * @param dots for each tile. The window of the game has 2, 3, 4 and 8. With 1 there are no names.
     * @param names whether to write the names of places, and draw the signs of shops and the like
     * @return the dots from the north west, in red, green and blue
     */
    int[] worldMap(int area, int x, int y, int tiles, int dots, boolean names);

    /**
     * @param x the first tile that the map has. It can show a part of the world at another place than where it is.
     * @param startX the tile of the world that the window of the game begins with
     * @param parts what it is made of: a floor, the first and the last tile of the world, and where the map has the first one
     */
    record WorldArea(int id, String name, int x, int y, int width, int height, int startX, int startY, List<int[]> parts) {
    }

    /** @param size from 0 to 2 */
    record WorldName(String text, int x, int y, int size, int colour) {
    }

    /** The number of the sign that an object has on the small map, or -1 */
    int signOf(int object);

    /** The picture of a sign on the small map, or null if it has none there */
    Sign sign(int id);

    /** One of the pictures that the client has for its small map: "mapdots", of which 1 is an NPC, or "compass". Null if there is no such one. */
    Sign mark(String name, int number);

    /** @param dots in opacity, red, green and blue, from the top left */
    record Sign(int width, int height, int[] dots) {
    }

    /** The ripples that the client draws on water with OpenGL: 16 pictures of 128 by 128 that follow each other in 4 seconds. Each dot has a byte for the ripples and one for how light it is where water flows. */
    byte[] ripples();

    /** What shows in things that mirror: the six sides around a place as OpenGL has them, in red, green and blue. Empty if the cache has none. */
    byte[] mirror();

    /** What the lamps of a map look like and how they flicker */
    Lights lights();

    /** Null if there is no such texture */
    Texture texture(int id);

    /**
     * @param palette the colour in red, green and blue of each colour of a lamp
     * @param noise what lamps flicker by that burn like a fire, from 0 to 4096
     * @param types the ways to flicker that are in the cache: pattern, frequency, amplitude and what is always there
     */
    record Lights(int[] palette, int[] noise, List<int[]> types) {
    }

    /** @param moves whether it has an animation */
    record ObjectInfo(int id, String name, int width, int length, int[] shapes, String[] options, boolean solid, boolean moves) {
    }

    /** @param onMap whether the small map shows a dot for it */
    record NpcInfo(int id, String name, int size, int combat, String[] options, boolean hasModel, boolean onMap) {
    }

    /**
     * @param rgb the colour without the texture, or -1 for a floor that is a hole
     * @param tint the colour that the texture is drawn with
     * @param seen the colour that one sees: of the texture in its tint, or the colour itself
     */
    record Floor(int id, int rgb, int tint, int texture, int size, boolean water, boolean blends, int seen) {
    }

    /**
     * @param dots red, green, blue and alpha of each dot, a row at a time
     * @param speedU how many times it goes around in 50 milliseconds for each dot of its size
     * @param effect how the client draws it, such as 4 for deep water
     * @param strength what else the client is told about its effect: for deep water 1 if its ripples move, for other water how much it wavers
     * @param added whether it is added to the colour of a face, and not multiplied with it
     */
    record Texture(int size, byte[] dots, int speedU, int speedV, int effect, int strength, boolean added) {
    }
}
