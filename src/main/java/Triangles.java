import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * Collects triangles for the graphics card of the page, small and in the order they have to be drawn.
 *
 * <p>The format, with the lowest byte first: how many corners there are, how many numbers there are for them, and how many parts. Then for each part
 * its level, kind and pass in a byte each, a byte of nothing, its first number and how many it has. Then the corners, {@link #CORNER} bytes
 * each: x, height and y in two bytes each, the texture in two and 65535 for none, the way it looks in a byte each, how much of the colour of the water is over it with 127 for all, red, green, blue and how solid it is,
 * where it is on the texture as two half floats, and the number of the object, or the colour of the water for {@link #BED} and for the water itself. Then the numbers, three corners for each triangle. Then how many
 * objects of the kind {@link #MOVING} there are, and {@link #MOVER} numbers for each: its own, its place, its level, and its id, shape and rotation. Last how
 * many levels have shadows of the sun, and for each its level and a byte for each dot of {@link SunShadows#SIDE} by as many.
 *
 * <p>Places are in units of 1/512 of a tile from the south west corner, with up as more. The page has north as less z, so it turns y around.
 */
final class Triangles {

    static final int GROUND = 0;
    static final int OBJECTS = 1;
    static final int BED = 2;
    /** Objects with an animation, as they stand before they move. They are left out when their poses are drawn instead. */
    static final int MOVING = 3;

    static final int SOLID = 0;
    /** The edges of floors that fade into their neighbours. They lie on what is solid. */
    static final int FADED = 1;
    static final int SEE_THROUGH = 2;

    static final int CORNER = 24;
    static final int MOVER = 8;

    /** How long a normal of one is as a byte. The client has some that are longer. */
    private static final float NORMAL = 63;

    private static final int KINDS = 4, PASSES = 3, PARTS = 4 * KINDS * PASSES;

    private final Js5TextureSource textures;
    private final Part[] parts = new Part[PARTS];
    private Part part;
    private int texture;
    private final List<int[]> movers = new ArrayList<>();
    private final List<Shadow> shadows = new ArrayList<>();

    private record Shadow(int level, byte[] dots) {
    }

    Triangles(Js5TextureSource textures) {
        this.textures = textures;
    }

    /** Starts a triangle. Three corners have to follow. */
    void begin(int level, int kind, int pass, int texture) {
        int at = (level * KINDS + kind) * PASSES + pass;
        if (parts[at] == null) {
            parts[at] = new Part();
        }
        part = parts[at];
        this.texture = texture == -1 ? 65535 : texture;
    }

    void corner(int x, int y, int z, float normalX, float normalY, float normalZ, int rgb, int alpha, float u, float v, int number) {
        corner(x, y, z, normalX, normalY, normalZ, rgb, alpha, u, v, number, 0);
    }

    /** @param sunk how much of the colour of the water is over it, from 0 to 1 */
    void corner(int x, int y, int z, float normalX, float normalY, float normalZ, int rgb, int alpha, float u, float v, int number, float sunk) {
        long a = (short) clamp(x) & 0xFFFFL | ((short) clamp(-y) & 0xFFFFL) << 16 | ((short) clamp(z) & 0xFFFFL) << 32 | (long) texture << 48;
        long b = normal(normalX) | normal(-normalY) << 8 | normal(normalZ) << 16 | (long) Math.round(sunk * 127) << 24 | (long) (rgb >> 16 & 0xFF) << 32 | (long) (rgb >> 8 & 0xFF) << 40 | (long) (rgb & 0xFF) << 48 | (long) alpha << 56;
        long c = Float.floatToFloat16(u) & 0xFFFFL | (Float.floatToFloat16(v) & 0xFFFFL) << 16 | (long) number << 32;
        part.add(a, b, c);
    }

    /** Something of the kind {@link #MOVING}, at the place where its poses belong */
    void mover(int number, int x, int y, int z, int level, int id, int shape, int rotation) {
        movers.add(new int[] {number, x, -y, z, level, id, shape, rotation});
    }

    void shadow(int level, byte[] dots) {
        shadows.add(new Shadow(level, dots));
    }

    private static int clamp(int value) {
        return Math.max(-32768, Math.min(32767, value));
    }

    private static long normal(float value) {
        return Math.max(-127, Math.min(127, Math.round(value * NORMAL))) & 0xFFL;
    }

    byte[] finish() {
        int corners = 0;
        int numbers = 0;
        int used = 0;
        for (Part one : parts) {
            if (one != null) {
                corners += one.corners;
                numbers += one.numbers;
                used++;
            }
        }
        ByteBuffer out = ByteBuffer.allocate(12 + used * 12 + corners * CORNER + numbers * 4 + 4 + movers.size() * MOVER * 4 + 4 + shadows.stream().mapToInt(one -> 4 + one.dots.length).sum()).order(ByteOrder.LITTLE_ENDIAN);
        out.putInt(corners).putInt(numbers).putInt(used);
        int first = 0;
        for (int i = 0; i < PARTS; i++) {
            if (parts[i] != null) {
                out.put((byte) (i / PASSES / KINDS)).put((byte) (i / PASSES % KINDS)).put((byte) (i % PASSES)).put((byte) 0).putInt(first).putInt(parts[i].numbers);
                first += parts[i].numbers;
            }
        }
        for (Part one : parts) {
            if (one != null) {
                for (int i = 0; i < one.corners * 3; i++) {
                    out.putLong(one.data[i]);
                }
            }
        }
        int before = 0;
        for (Part one : parts) {
            if (one != null) {
                for (int i = 0; i < one.numbers; i++) {
                    out.putInt(before + one.order[i]);
                }
                before += one.corners;
            }
        }
        out.putInt(movers.size());
        for (int[] mover : movers) {
            for (int value : mover) {
                out.putInt(value);
            }
        }
        out.putInt(shadows.size());
        for (Shadow one : shadows) {
            out.putInt(one.level).put(one.dots);
        }
        return out.array();
    }

    /** Triangles that are drawn together. Corners that are the same are kept once. */
    private static final class Part {

        private long[] data = new long[3 * 256];
        private int[] order = new int[1024];
        private int[] table = new int[1024];
        private int corners;
        private int numbers;

        private void add(long a, long b, long c) {
            if (numbers == order.length) {
                order = Arrays.copyOf(order, numbers * 2);
            }
            order[numbers++] = find(a, b, c);
        }

        private int find(long a, long b, long c) {
            int at = slot(a, b, c, table.length);
            while (table[at] != 0) {
                int known = (table[at] - 1) * 3;
                if (data[known] == a && data[known + 1] == b && data[known + 2] == c) {
                    return table[at] - 1;
                }
                at = at + 1 & table.length - 1;
            }
            if (corners * 3 == data.length) {
                data = Arrays.copyOf(data, data.length * 2);
            }
            data[corners * 3] = a;
            data[corners * 3 + 1] = b;
            data[corners * 3 + 2] = c;
            table[at] = ++corners;
            if (corners * 2 > table.length) {
                grow();
            }
            return corners - 1;
        }

        private void grow() {
            int[] larger = new int[table.length * 2];
            for (int i = 0; i < corners; i++) {
                int at = slot(data[i * 3], data[i * 3 + 1], data[i * 3 + 2], larger.length);
                while (larger[at] != 0) {
                    at = at + 1 & larger.length - 1;
                }
                larger[at] = i + 1;
            }
            table = larger;
        }

        private static int slot(long a, long b, long c, int size) {
            long mixed = (a * 0x9E3779B97F4A7C15L ^ b) * 0xC2B2AE3D27D4EB4FL ^ c * 0x165667B19E3779F9L;
            return (int) (mixed ^ mixed >>> 32) & size - 1;
        }
    }
}
