import com.jagex.core.constants.LocShapes;
import com.jagex.game.runetek6.config.loctype.LocType;
import com.jagex.graphics.Ground;
import org.redrune.maps.Scene;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * The hard shadows that the sun makes on the ground, as the client makes them with OpenGL. The software renderer of the client has none, so what
 * GlModel.ba, GlGround.fa and CA, GlShadowMap.addShadow and GlShadowMapBlock.updateTexture do is done here with its models and grounds.
 *
 * <p>A shadow is a map of dots of 32 units, 16 on a tile, that something either covers or not. Each level has its own.
 */
final class SunShadows {

    /** Toolkit.X(32), which the client asks for when it starts */
    private static final int SCALE = 5;
    private static final int DOTS = 16;

    /** The dots along a side of a piece, with one more on each side so that the graphics card can blend over its edge */
    static final int SIDE = Scene.CHUNK * DOTS + 2;

    /** How dark a dot is out of 255, and how much of that it gets from each neighbour if only they are covered */
    private static final int DARK = 68;
    private static final int EDGE = 17;

    /** What the client's own sun has, which comes from -200, -240, -200 */
    private static final int USUAL_SLOPE = 213;

    private static final int KEPT = 1500;

    private final Js5TextureSource textures;
    /** The shadows of objects without an animation, which are the same wherever they stand */
    private final Map<String, GlShadow> known = new LinkedHashMap<>(256, 0.75F, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, GlShadow> eldest) {
            return size() > KEPT;
        }
    };
    private int slopeX;
    private int slopeZ;

    SunShadows(Js5TextureSource textures) {
        this.textures = textures;
    }

    /** @param sun where the light goes, with up as less, see GlToolkit.ZA and Static588.applyEnvironmentLighting */
    void sun(int[] sun) {
        int x = slope(sun[0], sun[1]);
        int z = slope(sun[2], sun[1]);
        if (x != slopeX || z != slopeZ) {
            known.clear();
        }
        slopeX = x;
        slopeZ = z;
    }

    /** How many tiles around a piece have to be known, as shadows are longer when the sun is low */
    int reach(int usual, int most) {
        int steepest = Math.max(Math.abs(slopeX), Math.abs(slopeZ));
        return Math.max(usual, Math.min(most, usual * steepest / USUAL_SLOPE + 1));
    }

    static int slope(int side, int down) {
        return (int) ((float) (side << 2) * 256.0F / (float) (down << 2));
    }

    /** The shadow of an object as LocType.modelAndShadow asks for it: before it is bent to the ground. Null if there is none. */
    GlShadow of(JavaToolkit toolkit, LocType type, int shape, int rotation, int mask) {
        String key = type.id + "/" + shape + "/" + rotation;
        if (known.containsKey(key)) {
            return known.get(key);
        }
        boolean diagonal = shape == LocShapes.CENTREPIECE_STRAIGHT && rotation > 3;
        JavaModel model = (JavaModel) type.model(toolkit, diagonal ? mask | 0x5 : mask, null, rotation, shape);
        if (model != null && diagonal) {
            model.a(2048);
        }
        GlShadow shadow = model == null ? null : of(model);
        known.put(key, shadow);
        return shadow;
    }

    /** See GlModel.ba and drawShadow */
    GlShadow of(JavaModel model) {
        if (model.faceCount == 0) {
            return null;
        }
        int[] x = new int[model.vertexCount];
        int[] z = new int[model.vertexCount];
        int lowX = Integer.MAX_VALUE, highX = Integer.MIN_VALUE, lowZ = Integer.MAX_VALUE, highZ = Integer.MIN_VALUE;
        for (int i = 0; i < model.vertexCount; i++) {
            x[i] = model.vertexX[i] - (model.vertexY[i] * slopeX >> 8) >> SCALE;
            z[i] = model.vertexZ[i] - (model.vertexY[i] * slopeZ >> 8) >> SCALE;
            lowX = Math.min(lowX, x[i]);
            highX = Math.max(highX, x[i]);
            lowZ = Math.min(lowZ, z[i]);
            highZ = Math.max(highZ, z[i]);
        }
        GlShadow shadow = new GlShadow(null, highX + 1 - lowX, highZ + 1 - lowZ);
        shadow.method6544(highX, lowZ, highZ, lowX);
        boolean[] replaced = new boolean[model.faceCount];
        if (model.billboardFaces != null) {
            for (var billboard : model.billboardFaces) {
                replaced[billboard.face] |= billboard.hideFace;
            }
        }
        for (int face = 0; face < model.faceCount; face++) {
            int texture = model.faceTextures == null ? -1 : model.faceTextures[face];
            // How solid a face is does not matter: the client compares a signed byte with 128
            if (replaced[face] || model.shadingType != null && model.shadingType[face] == 2 || texture != -1 && textures.getMetrics(texture & 0xFFFF).skipFaces) {
                continue;
            }
            int a = model.faceA[face] & 0xFFFF;
            int b = model.faceB[face] & 0xFFFF;
            int c = model.faceC[face] & 0xFFFF;
            fill(shadow, x[a] - lowX, z[a] - lowZ, x[b] - lowX, z[b] - lowZ, x[c] - lowX, z[c] - lowZ);
        }
        return shadow;
    }

    /** Only what looks to the sun has a shadow, or everything would be drawn twice */
    private static void fill(GlShadow shadow, int ax, int az, int bx, int bz, int cx, int cz) {
        if ((ax - bx) * (bz - cz) - (cx - bx) * (bz - az) > 0) {
            shadow.fillTriangle(ax, az, bx, bz, cz, cx);
        }
    }

    /** The shadow of a tile of a floor, see GlGround.method6667 */
    private static GlShadow of(JavaGenericBlendedTile tile) {
        GlShadow shadow = new GlShadow(null, DOTS, DOTS);
        shadow.method6544(DOTS, 0, DOTS, 0);
        for (int face = 0; face < tile.faceCount; face++) {
            int a = face * 3;
            fill(shadow, tile.verticesX[a] >> SCALE, tile.verticesZ[a] >> SCALE, tile.verticesX[a + 1] >> SCALE, tile.verticesZ[a + 1] >> SCALE, tile.verticesX[a + 2] >> SCALE, tile.verticesZ[a + 2] >> SCALE);
        }
        return shadow;
    }

    /** What is covered on each level of a piece and around it */
    final class Cover {

        /** One more dot on each side than is sent, as the edge of a shadow is told from its neighbours */
        private static final int WIDE = SIDE + 2;

        private final Ground[] floors;
        /** The first dot that is kept */
        private final int first;
        private final byte[][] covered = new byte[ClientScene.LEVELS][];

        Cover(Ground[] floors, int margin) {
            this.floors = floors;
            first = margin * DOTS - 2;
        }

        /** Puts the shadow of something on its own floor and all below it, see Static630.addShadow */
        void add(GlShadow shadow, int level, int x, int z) {
            int height = floors[level].averageHeight(x, z);
            for (int under = 0; under <= level; under++) {
                put(shadow, under, x, height - floors[under].averageHeight(x, z), z);
            }
        }

        /** The shadows of the floors on those below them, see Static374.method5303 */
        void floor(int level, JavaGround ground, RecordingGround recorded, int size) {
            for (int x = 0; x < size; x++) {
                for (int z = 0; z < size; z++) {
                    JavaGenericBlendedTile tile = ground.genericBlendedTiles == null ? null : ground.genericBlendedTiles[x][z];
                    if (tile == null || !recorded.castsFloorShadow(x, z)) {
                        continue;
                    }
                    GlShadow shadow = of(tile);
                    for (int under = level - 1; under >= 0; under--) {
                        int height = 0;
                        for (int corner = 0; corner < 4; corner++) {
                            int cornerX = x + (corner & 1);
                            int cornerZ = z + (corner >> 1);
                            height += floors[level].getHeight(cornerX, cornerZ) - floors[under].getHeight(cornerX, cornerZ);
                        }
                        put(shadow, under, x << 9, height / 4, z << 9);
                    }
                }
            }
        }

        /** See GlGround.CA and GlShadowMap.addShadow */
        private void put(GlShadow shadow, int level, int x, int height, int z) {
            int left = (x - (height * slopeX >> 8) >> SCALE) + shadow.anInt7350 - first;
            int bottom = (z - (height * slopeZ >> 8) >> SCALE) + shadow.anInt7353 - first;
            for (int row = Math.max(0, -bottom); row < shadow.anInt7344 && bottom + row < WIDE; row++) {
                for (int dot = Math.max(0, -left); dot < shadow.anInt7345 && left + dot < WIDE; dot++) {
                    if (shadow.aByteArray85[row * shadow.anInt7345 + dot] != 0) {
                        if (covered[level] == null) {
                            covered[level] = new byte[WIDE * WIDE];
                        }
                        covered[level][(bottom + row) * WIDE + left + dot] = 1;
                    }
                }
            }
        }

        /** How dark each dot of a level is, from the south west and row after row to the north. Null if there is no shadow. See GlShadowMapBlock.updateTexture. */
        byte[] dots(int level) {
            byte[] from = covered[level];
            if (from == null) {
                return null;
            }
            byte[] dots = new byte[SIDE * SIDE];
            for (int z = 0; z < SIDE; z++) {
                for (int x = 0; x < SIDE; x++) {
                    int at = (z + 1) * WIDE + x + 1;
                    dots[z * SIDE + x] = (byte) (from[at] != 0 ? DARK : EDGE * (from[at - 1] + from[at + 1] + from[at - WIDE] + from[at + WIDE]));
                }
            }
            return dots;
        }

        void addTo(Triangles out) {
            for (int level = 0; level < covered.length; level++) {
                byte[] dots = dots(level);
                if (dots != null) {
                    out.shadow(level, dots);
                }
            }
        }
    }
}
