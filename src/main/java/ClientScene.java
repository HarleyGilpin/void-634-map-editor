import com.jagex.IndexedImage;
import com.jagex.core.constants.LocShapes;
import com.jagex.core.constants.ModeGame;
import com.jagex.core.datastruct.key.IntNode;
import com.jagex.core.datastruct.key.IterableHashTable;
import com.jagex.core.datastruct.key.Node;
import com.jagex.core.datastruct.key.StringNode;
import com.jagex.game.Animator;
import com.jagex.game.collision.CollisionMap;
import com.jagex.game.runetek6.config.Js5ConfigGroup;
import com.jagex.game.runetek6.config.bastype.BASType;
import com.jagex.game.runetek6.config.bastype.BASTypeList;
import com.jagex.game.runetek6.config.defaults.DefaultsGroup;
import com.jagex.game.runetek6.config.defaults.MapDefaults;
import com.jagex.game.runetek6.config.defaults.WearposDefaults;
import com.jagex.game.runetek6.config.flotype.FloorOverlayType;
import com.jagex.game.runetek6.config.flotype.FloorOverlayTypeList;
import com.jagex.game.runetek6.config.flutype.FloorUnderlayType;
import com.jagex.game.runetek6.config.flutype.FloorUnderlayTypeList;
import com.jagex.game.runetek6.config.lighttype.LightType;
import com.jagex.game.runetek6.config.lighttype.LightTypeList;
import com.jagex.game.runetek6.config.loctype.LocType;
import com.jagex.game.runetek6.config.loctype.LocTypeList;
import com.jagex.game.runetek6.config.meltype.MapElementType;
import com.jagex.game.runetek6.config.meltype.MapElementTypeList;
import com.jagex.game.runetek6.config.msitype.MSITypeList;
import com.jagex.game.runetek6.config.npctype.NPCType;
import com.jagex.game.runetek6.config.npctype.NPCTypeList;
import com.jagex.game.runetek6.config.seqtype.SeqTypeList;
import com.jagex.game.runetek6.config.vartype.TimedVarDomain;
import com.jagex.game.runetek6.config.vartype.bit.VarBitTypeListClient;
import com.jagex.game.runetek6.config.vartype.player.VarPlayerTypeListClient;
import com.jagex.graphics.EnvironmentLight;
import com.jagex.graphics.ModelAndShadow;
import com.jagex.graphics.TextureMetrics;
import com.jagex.graphics.TextureSource;
import com.jagex.game.runetek6.config.billboardtype.BillboardTypeList;
import com.jagex.js5.Js5Archive;
import com.jagex.js5.js5;
import com.jagex.math.ColourUtils;
import com.jagex.Entity;
import org.redrune.maps.Land;
import org.redrune.maps.Scene;
import org.redrune.osrs.Cache;
import org.redrune.osrs.ClientCache;
import sun.misc.Unsafe;

import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.function.Supplier;

/**
 * Builds pieces of a map with the classes of the client, in the order the client does it, so that they look as they will in the game. It
 * is in the default package because the map classes of the client are.
 *
 * <p>The export module of the client does the same for whole squares of a cache. This is for pieces that change while somebody draws on them.
 */
public final class ClientScene implements Scene {

    /** The tiles around a piece that are built too, since colours run on into their neighbours, and objects stand on their ground */
    private static final int MARGIN = 10;
    /** The same for the piece at work. It is more while the sun is low, and at most this. */
    private int margin = MARGIN;
    private static final int MOST_MARGIN = 26;
    static final int LEVELS = 4;
    private static final int LANGUAGE = 0;

    /** Asks for models that are not lit, so that they still have their own colours. 0x800 is what the client asks for every object. */
    private static final int UNLIT = 0x800 | 0x10000;

    /** The light that the ground has before the sun and without the {@link #shade} of what stands on it, out of 128 */
    private static final int GROUND_LIGHT = 74;
    private static final byte FULL_LIGHT = 127;
    private static final int HIDDEN_ALPHA = 255;
    private static final int SMEAR_ALPHA = 254;
    /** After so many of its textures the ripples on the water begin again */
    private static final int RIPPLES = 8;

    /** Cycles from one pose to the next, and how many there are at most of a long animation */
    private static final int SMOOTH = 2;
    private static final int MOST_POSES = 120;

    private static final int BLENDED = 2;
    private static final int CUT_OUT = 1;
    /** Effects whose opacity says how much something shines or mirrors, see Static501.method6715 */
    private static final int SHINES = 1;
    private static final int MIRRORS = 7;
    /** The texture is added to the colour, see GlToolkit.setColourOp */
    private static final int ADDED = 3;

    private final ClientSettings.More more;
    private final JavaToolkit toolkit;
    private final Js5TextureSource textures;
    private final SunShadows shadows;
    private final NPCTypeList npcs;
    private final BASTypeList stances;
    private final MapElementTypeList elements;
    /** Null if the cache has no world map */
    private final ClientWorldMap worldMap;

    public ClientScene(Cache cache) {
        more = new ClientSettings.More(cache);
        js5 models = ClientCache.open(cache, Js5Archive.MODELS);
        if (cache.hasIndex(37)) {
            models.osrs = ClientCache.open(cache, 37);
        }
        js5 config = ClientCache.open(cache, Js5Archive.CONFIG);
        configs = config;
        textures = new Js5TextureSource(ClientCache.open(cache, Js5Archive.MATERIALS), ClientCache.open(cache, Js5Archive.TEXTURES), ClientCache.open(cache, Js5Archive.SPRITES));
        shadows = new SunShadows(textures);
        Palette.install();
        toolkit = new JavaToolkit((TextureSource) textures);
        BillboardTypeList.configClient = ClientCache.open(cache, Js5Archive.CONFIG_BILLBOARD);
        FloorOverlayTypeList.instance = new FloorOverlayTypeList(ModeGame.RUNESCAPE, LANGUAGE, config);
        FloorUnderlayTypeList.instance = new FloorUnderlayTypeList(ModeGame.RUNESCAPE, LANGUAGE, config);
        LocTypeList.instance = new LocTypeList(ModeGame.RUNESCAPE, LANGUAGE, true, ClientSettings.open(cache, Js5Archive.CONFIG_LOC, models, more), models);
        VarBitTypeListClient.instance = new VarBitTypeListClient(ModeGame.RUNESCAPE, LANGUAGE, ClientCache.open(cache, Js5Archive.CONFIG_STRUCT));
        VarPlayerTypeListClient.instance = new VarPlayerTypeListClient(ModeGame.RUNESCAPE, LANGUAGE, config);
        TimedVarDomain.instance = new TimedVarDomain();
        Animator.setSeqTL(new SeqTypeList(ModeGame.RUNESCAPE, LANGUAGE, ClientCache.open(cache, Js5Archive.CONFIG_SEQ), ClientCache.open(cache, Js5Archive.ANIMS), ClientCache.open(cache, Js5Archive.BASES)));
        npcs = new NPCTypeList(ModeGame.RUNESCAPE, LANGUAGE, true, ClientSettings.open(cache, Js5Archive.CONFIG_NPC, models, more), models);
        stances = new BASTypeList(ModeGame.RUNESCAPE, LANGUAGE, config, slots(ClientCache.open(cache, Js5Archive.DEFAULTS)));
        elements = new MapElementTypeList(ModeGame.RUNESCAPE, LANGUAGE, config, ClientCache.open(cache, Js5Archive.SPRITES));
        MSITypeList.instance = new MSITypeList(ModeGame.RUNESCAPE, LANGUAGE, config, ClientCache.open(cache, Js5Archive.SPRITES));
        js5 defaults = ClientCache.open(cache, Js5Archive.DEFAULTS);
        MapDefaults.skyboxes = null;
        if (defaults.isValidGroup(DefaultsGroup.MAP)) {
            MapDefaults.decode(defaults.getfile(DefaultsGroup.MAP));
        }
        ClientOptions.instance = options();
        worldMap = !cache.hasIndex(Js5Archive.WORLDMAPDATA) ? null : new ClientWorldMap(ClientAreas.open(cache),
            cache.hasIndex(Js5Archive.FONTMETRICS) ? ClientCache.open(cache, Js5Archive.FONTMETRICS) : null, ClientCache.open(cache, Js5Archive.SPRITES), toolkit, elements);
    }

    /** What players wear where. Before that was in the cache, as in 634, the client itself knew it. Only the looks of players need it, and nothing on a map. */
    private static WearposDefaults slots(js5 defaults) {
        if (defaults.isValidGroup(DefaultsGroup.WEARPOS)) {
            return new WearposDefaults(defaults);
        }
        WearposDefaults none = new WearposDefaults();
        none.hidden = new int[256]; // room for each slot that a byte can say
        return none;
    }

    // ---------------------------------------------------------------------------------------------------------------- pieces of a map

    @Override
    public byte[] chunk(Land land, int chunkX, int chunkY) {
        int[] sun = land.sun(chunkX * CHUNK, chunkY * CHUNK);
        if (sun != null) {
            shadows.sun(sun);
        }
        margin = sun == null ? MARGIN : shadows.reach(MARGIN, MOST_MARGIN);
        int size = CHUNK + 2 * margin;
        int fromX = chunkX * CHUNK - margin;
        int fromY = chunkY * CHUNK - margin;
        Land.Bed bed = land.bed(fromX, fromY, fromX + size - 1, fromY + size - 1);
        prepare(size, bed != null);
        MapRegion region = region(land, fromX, fromY, size);

        MapRegion under = null;
        if (bed != null) {
            under = new MapRegion(1, size, size, true);
            Static379.setUnderwater(true);
            for (int x = 0; x <= size; x++) {
                for (int y = 0; y <= size; y++) {
                    under.tileHeights[0][x][y] = bed.depth(fromX + x, fromY + y);
                    if (x < size && y < size) {
                        under.underlay[0][x][y] = (short) bed.underlay(fromX + x, fromY + y);
                        under.overlay[0][x][y] = (short) bed.overlay(fromX + x, fromY + y);
                        under.tileShapes[0][x][y] = (byte) bed.shape(fromX + x, fromY + y);
                        under.tileDirections[0][x][y] = (byte) bed.rotation(fromX + x, fromY + y);
                    }
                }
            }
            under.addHeightOffsets(region.tileHeights[0]);
            under.createGrounds(null, toolkit, null);
            Static379.setUnderwater(false);
        }

        region.createGrounds(under == null ? null : under.tileHeights, toolkit, collision(size));
        List<Standing> standing = stand(region, land.objects(fromX + 1, fromY + 1, fromX + size - 2, fromY + size - 2), fromX, fromY);

        RecordingGround[] recorded = record(Static706.floor);
        region.load(toolkit, under == null ? null : Static693.underwaterGround[0], null);
        restore(Static706.floor, recorded);

        Triangles out = new Triangles(textures);
        sea = null;
        if (under != null) {
            Static379.setUnderwater(true);
            RecordingGround[] below = record(Static693.underwaterGround);
            under.load(toolkit, null, Static706.floor[0]);
            restore(Static693.underwaterGround, below);
            Static379.setUnderwater(false);
            sea = below[0];
            ground(out, (JavaGround) Static693.underwaterGround[0], below[0], 0, true, land.worldX() + fromX, land.worldY() + fromY);
        }
        for (int level = 0; level < LEVELS; level++) {
            ground(out, (JavaGround) Static706.floor[level], recorded[level], level, false, land.worldX() + fromX, land.worldY() + fromY);
        }

        if (sun != null) {
            shade(standing, recorded, size).addTo(out);
        }
        shareLight(standing);
        int first = margin * 512;
        for (Standing one : standing) {
            int x = one.placed.x() - chunkX * CHUNK;
            int y = one.placed.y() - chunkY * CHUNK;
            if (x >= 0 && y >= 0 && x < CHUNK && y < CHUNK) {
                draw(out, one, first);
            }
        }
        return out.finish();
    }

    /** What the sun does not get to */
    private SunShadows.Cover shade(List<Standing> standing, RecordingGround[] recorded, int size) {
        SunShadows.Cover cover = shadows.new Cover(Static706.floor, margin);
        for (int level = 1; level < LEVELS; level++) {
            cover.floor(level, (JavaGround) Static706.floor[level], recorded[level], size);
        }
        for (Standing one : standing) {
            for (Object part : new Object[] {one.first, one.second}) {
                if (part instanceof Entity entity) {
                    try {
                        GlShadow shadow = shadow(entity);
                        if (shadow != null) {
                            cover.add(shadow, entity.virtualLevel, entity.x, entity.z);
                        }
                    } catch (RuntimeException broken) {
                        // An object that the client cannot build has no shadow
                    }
                }
            }
        }
        return cover;
    }

    /** See the addShadow of each of them */
    private GlShadow shadow(Entity part) {
        return switch (part) {
            case StaticWall wall -> shadow(wall.id, wall.shape, wall.rotation);
            case StaticWallDecor decor -> shadow(decor.id, LocShapes.WALLDECOR_STRAIGHT_NOOFFSET, decor.rotation);
            case StaticGroundDecor decor -> shadow(decor.id, LocShapes.GROUNDDECOR, decor.rotation);
            case StaticLocation location when location.shape == LocShapes.CENTREPIECE_DIAGONAL -> shadow(location.id, LocShapes.CENTREPIECE_STRAIGHT, location.rotation + 4);
            case StaticLocation location -> shadow(location.id, location.shape, location.rotation);
            case DynamicWall wall -> shadow(wall.entity);
            case DynamicWallDecor decor -> shadow(decor.entity);
            case DynamicGroundDecor decor -> shadow(decor.entity);
            case DynamicLocation location -> shadow(location.entity);
            default -> null;
        };
    }

    private GlShadow shadow(int id, int shape, int rotation) {
        LocType type = LocTypeList.instance.list(id);
        return type.hardshadow ? shadows.of(toolkit, type, shape, rotation, UNLIT) : null;
    }

    /** Of an object with an animation in its first pose. In the game its shadow moves with it. */
    private GlShadow shadow(LocEntity entity) {
        if (!LocTypeList.instance.list(entity.id).hardshadow) {
            return null;
        }
        Pose pose = pose(entity);
        return pose == null ? null : pose.model != null ? shadows.of(pose.model) : shadows.of(toolkit, pose.type, LocShapes.isWallDecor(pose.shape) ? LocShapes.WALLDECOR_STRAIGHT_NOOFFSET : pose.shape, pose.rotation, UNLIT);
    }

    /** Reads the ground around a piece the way the client gets it from the files of a map */
    private static MapRegion region(Land land, int fromX, int fromY, int size) {
        MapRegion region = new MapRegion(LEVELS, size, size, false);
        for (int level = 0; level < LEVELS; level++) {
            for (int x = 0; x <= size; x++) {
                for (int y = 0; y <= size; y++) {
                    region.tileHeights[level][x][y] = land.height(level, fromX + x, fromY + y);
                    if (x < size && y < size) {
                        region.underlay[level][x][y] = (short) land.underlay(level, fromX + x, fromY + y);
                        region.overlay[level][x][y] = (short) land.overlay(level, fromX + x, fromY + y);
                        region.tileShapes[level][x][y] = (byte) land.shape(level, fromX + x, fromY + y);
                        region.tileDirections[level][x][y] = (byte) land.rotation(level, fromX + x, fromY + y);
                        Static280.tileFlags[level][x][y] = (byte) land.flags(level, fromX + x, fromY + y);
                    }
                }
            }
        }
        return region;
    }

    /** Sets up the scene the way the client does before it builds what is around a player, with all details on */
    private void prepare(int size, boolean underwater) {
        Static720.mapWidth = size;
        Static501.mapLength = size;
        shades.clear();
        Static708.resetTileFlags(size, size);
        Static21.initScene(toolkit, 1, size, size, 25, underwater, false);
        Static439.hardShadows = 0;
        Static428.highMemory = true;
        Static50.highWaterDetail = true;
        Static305.highLightDetail = false;
        Static404.renderShadows = false;
        AnimatedBackground.level = -1;
        Static718.groundBlending = true;
        Static196.textures = true;
    }

    private static CollisionMap[] collision(int size) {
        CollisionMap[] maps = new CollisionMap[LEVELS];
        for (int level = 0; level < LEVELS; level++) {
            maps[level] = CollisionMap.create(size, size);
        }
        return maps;
    }

    /** Puts something in front of each ground that keeps the colours it is given, before the ground changes them for the screen */
    private RecordingGround[] record(com.jagex.graphics.Ground[] grounds) {
        RecordingGround[] recorded = new RecordingGround[grounds.length];
        for (int level = 0; level < grounds.length; level++) {
            JavaGround ground = (JavaGround) grounds[level];
            for (byte[] column : ground.lightLevels) {
                Arrays.fill(column, FULL_LIGHT);
            }
            int[][] shade = shade(ground.shadowLevels);
            for (byte[] column : ground.shadowLevels) {
                Arrays.fill(column, (byte) 0);
            }
            recorded[level] = new RecordingGround(ground);
            shades.put(recorded[level], shade);
            grounds[level] = recorded[level];
        }
        return recorded;
    }

    /** How dark the ground is at each corner of a tile by what stands around it. The client softens it like this for OpenGL, see GlGround.YA. */
    private static int[][] shade(byte[][] levels) {
        int[][] soft = new int[levels.length][levels[0].length];
        for (int x = 1; x < levels.length - 1; x++) {
            for (int z = 1; z < levels[x].length - 1; z++) {
                soft[x][z] = (levels[x][z] >> 1) + (levels[x + 1][z] >> 3) + (levels[x - 1][z] >> 2) + (levels[x][z - 1] >> 2) + (levels[x][z + 1] >> 3);
            }
        }
        return soft;
    }

    /** The light on a place in a tile before the sun, out of 128 */
    private int groundLight(RecordingGround ground, int x, int z, int inX, int inZ) {
        int[][] shade = shades.get(ground);
        int south = shade[x][z] + ((shade[x + 1][z] - shade[x][z]) * inX >> 9);
        int north = shade[x][z + 1] + ((shade[x + 1][z + 1] - shade[x][z + 1]) * inX >> 9);
        return GROUND_LIGHT - (inZ * (north - south) >> 9) - south;
    }

    private final Map<RecordingGround, int[][]> shades = new IdentityHashMap<>();

    private static void restore(com.jagex.graphics.Ground[] grounds, RecordingGround[] recorded) {
        for (int level = 0; level < grounds.length; level++) {
            grounds[level] = recorded[level].real();
        }
    }

    // ---------------------------------------------------------------------------------------------------------------- the map in the corner

    /** What the client draws for a tile on its small map, and the colours it has there for walls and for doors. It makes both a bit different each time. */
    private static final int DOTS = 4;
    private static final int WALLS = 0xFFEEEEEE;
    private static final int DOORS = 0xFFEE0000;

    @Override
    public int[] plan(Land land, int chunkX, int chunkY, int level) {
        int size = CHUNK + 2 * MARGIN;
        int fromX = chunkX * CHUNK - MARGIN;
        int fromY = chunkY * CHUNK - MARGIN;
        prepare(size, false);
        MapRegion region = region(land, fromX, fromY, size);
        region.createGrounds(null, toolkit, collision(size));
        stand(region, land.objects(fromX + 1, fromY + 1, fromX + size - 2, fromY + size - 2), fromX, fromY);
        RecordingGround[] recorded = record(Static706.floor);
        region.load(toolkit, null, null);
        restore(Static706.floor, recorded);

        int wide = size * DOTS;
        JavaRgbSprite picture = (JavaRgbSprite) toolkit.createSprite(wide, wide, false);
        toolkit.swapSurface(new JavaOffscreenSurface(toolkit, picture, new JavaDepthBuffer(wide, wide)));
        try {
            toolkit.la();
            toolkit.GA(0xFF000000);
            boolean[][] seen = new boolean[size + 1][size + 1];
            // From here on as Minimap.drawLevel does it
            for (int above = level; above < LEVELS; above++) {
                for (int x = 0; x < size; x++) {
                    for (int z = 0; z < size; z++) {
                        seen[x][z] = Static696.isTileVisibleFrom(z, level, x, above);
                    }
                }
                floorPlan((JavaGround) Static706.floor[above], recorded[above], seen, size);
                for (int x = 0; x < size; x++) {
                    for (int z = 0; z < size; z++) {
                        int there = Static441.isBridgeAt(z, x) ? above - 1 : above;
                        if (seen[x][z] && there >= 0) {
                            Minimap.drawLocs(toolkit, WALLS, x, z, x * DOTS, (size - 1 - z) * DOTS, there, DOORS);
                        }
                    }
                }
            }
        } finally {
            toolkit.restoreSurface();
        }
        int side = CHUNK * DOTS;
        int[] dots = new int[side * side];
        for (int y = 0; y < side; y++) {
            for (int x = 0; x < side; x++) {
                dots[y * side + x] = picture.pixels[(y + MARGIN * DOTS) * wide + x + MARGIN * DOTS] | 0xFF000000;
            }
        }
        return dots;
    }

    /** The floors as GlGround.drawMinimap draws them, since without OpenGL the client has them darker */
    private void floorPlan(JavaGround ground, RecordingGround recorded, boolean[][] seen, int size) {
        if (ground.genericBlendedTiles == null) {
            return;
        }
        JavaThreadResource resource = toolkit.threadResource(Thread.currentThread());
        Rasterizer rasterizer = resource.rasterizer;
        rasterizer.alpha = 0;
        rasterizer.clamp = true;
        rasterizer.fastScanline = false;
        rasterizer.halfBlend = false;
        boolean before = resource.zWrite;
        toolkit.C(false);
        toolkit.ya();
        float[] px = new float[3];
        float[] py = new float[3];
        int[] rgb = new int[3];
        for (int x = 0; x < size; x++) {
            for (int z = 0; z < size; z++) {
                JavaGenericBlendedTile tile = ground.genericBlendedTiles[x][z];
                int[] colours = recorded.minimapHsl(x, z);
                if (!seen[x][z] || tile == null || colours == null) {
                    continue;
                }
                for (int corner = 0; corner < tile.faceCount * 3; corner++) {
                    int inX = tile.verticesX[corner];
                    int inZ = tile.verticesZ[corner];
                    int i = corner % 3;
                    px[i] = x * DOTS + inX * DOTS / ground.tileSize;
                    py[i] = (size - z) * DOTS - inZ * DOTS / ground.tileSize;
                    slope(ground, x, z, inX, inZ);
                    rgb[i] = lit(GlTint.untextured(colours[corner] & 0xFFFF, groundLight(recorded, x, z, inX, inZ)));
                    if (i == 2) {
                        rasterizer.renderTriangleRgb(py[0], py[1], py[2], px[0], px[1], px[2], 100, 100, 100, rgb[0], rgb[1], rgb[2]);
                    }
                }
            }
        }
        rasterizer.fastScanline = true;
        toolkit.C(before);
    }

    /** A colour in the light that the client has for its small map in any place and with its usual brightness, on ground that lies like {@link #slope}. See Static104.resetLighting. */
    private int lit(int rgb) {
        float to = (float) Math.sqrt(200 * 200 * 2 + 240 * 240);
        float sun = (slope[0] * -200 + slope[1] * -240 + slope[2] * -200) / to;
        float light = 0.9F * 1.1523438F + sun * (sun > 0 ? 0.69921875F : 1.2F);
        int out = 0;
        for (int shift = 0; shift <= 16; shift += 8) {
            out |= Math.max(0, Math.min(255, (int) ((rgb >> shift & 0xFF) * light))) << shift;
        }
        return out;
    }

    @Override
    public List<WorldArea> worldAreas() {
        return worldMap == null ? List.of() : worldMap.areas();
    }

    @Override
    public List<WorldName> worldNames(int area) {
        return worldMap == null ? List.of() : worldMap.names(area);
    }

    @Override
    public int[] worldMap(int area, int x, int y, int tiles, int dots, boolean names) {
        if (worldMap == null) {
            throw new IllegalArgumentException("This cache has no world map");
        }
        return worldMap.draw(area, x, y, tiles, dots, names);
    }

    @Override
    public int signOf(int object) {
        LocType type = LocTypeList.instance.list(object);
        int sign = type.mapelement;
        if (type.multiloc != null) {
            for (int other : type.multiloc) {
                if (other != -1 && LocTypeList.instance.list(other).mapelement >= 0) {
                    sign = LocTypeList.instance.list(other).mapelement;
                }
            }
        }
        return sign;
    }

    @Override
    public Sign sign(int id) {
        MapElementType type = elements.list(id);
        if (type == null || !type.showOnMinimap || !type.variableTest(TimedVarDomain.instance)) {
            return null;
        }
        return sign(type.sprite == -1 ? null : IndexedImage.loadFirst(elements.sprites, type.sprite, 0));
    }

    @Override
    public Sign mark(String name, int number) {
        int group = elements.sprites.getgroupid(name);
        IndexedImage[] images = group == -1 ? null : IndexedImage.load(elements.sprites, group, 0);
        return images == null || number < 0 || number >= images.length ? null : sign(images[number]);
    }

    private static Sign sign(IndexedImage image) {
        if (image == null) {
            return null;
        }
        int width = image.offX1 + image.width + image.offX2;
        int height = image.offY1 + image.height + image.offY2;
        int[] dots = new int[width * height];
        for (int y = 0; y < image.height; y++) {
            for (int x = 0; x < image.width; x++) {
                int from = y * image.width + x;
                int colour = image.palette[image.raster[from] & 0xFF];
                int alpha = image.alpha != null ? image.alpha[from] & 0xFF : image.raster[from] == 0 ? 0 : 255;
                dots[(y + image.offY1) * width + x + image.offX1] = alpha << 24 | colour;
            }
        }
        return new Sign(width, height, dots);
    }

    // ---------------------------------------------------------------------------------------------------------------- objects

    /** What the client keeps for an object: up to two walls or decorations, or one thing that stands on its tiles */
    private record Standing(Land.Placed placed, Object first, Object second) {
    }

    private List<Standing> stand(MapRegion region, List<Land.Placed> objects, int fromX, int fromY) {
        Static404.renderShadows = true; // it also says that walls share their light
        List<Standing> standing = new ArrayList<>(objects.size());
        Set<Object> seen = Collections.newSetFromMap(new IdentityHashMap<>());
        for (Land.Placed placed : objects) {
            int x = placed.x() - fromX;
            int y = placed.y() - fromY;
            try {
                region.loadLocation(x, y, placed.level(), placed.level(), placed.id(), placed.shape(), placed.rotation(), -1, null, toolkit);
            } catch (RuntimeException broken) {
                continue; // the client has no such object or shape, and shows nothing either
            }
            Tile tile = Static478.floorTiles[placed.level()][x][y];
            if (tile == null) {
                continue;
            }
            Object first = null;
            Object second = null;
            if (placed.shape() <= LocShapes.WALL_SQUARECORNER) {
                first = tile.wall;
                second = tile.adjacentWall;
            } else if (LocShapes.isWallDecor(placed.shape())) {
                first = tile.wallDecor;
                second = tile.wallDecor2;
            } else if (placed.shape() == LocShapes.GROUNDDECOR) {
                first = tile.groundDecor;
            } else {
                for (PositionEntityNode node = tile.head; node != null; node = node.node) {
                    if (!seen.contains(node.entity)) {
                        first = node.entity;
                    }
                }
            }
            if (first != null && seen.add(first)) {
                standing.add(new Standing(placed, first, second));
            }
        }
        Static404.renderShadows = false;
        return standing;
    }

    /**
     * Lights walls, roofs and the like that touch each other as one, as Static323.shareLights does it. That one works out the colours of the software
     * renderer right after, and throws away what the graphics card needs.
     */
    private void shareLight(List<Standing> standing) {
        // The software renderer also leaves out faces that touch, and OpenGL does not
        Map<JavaModel, byte[]> before = new IdentityHashMap<>();
        for (Standing one : standing) {
            for (Object part : new Object[] {one.first, one.second}) {
                if (shared(part) instanceof JavaModel model && model.shadingType != null) {
                    before.put(model, model.shadingType);
                    model.shadingType = model.shadingType.clone();
                }
            }
        }
        shareLight();
        for (Standing one : standing) {
            for (Object part : new Object[] {one.first, one.second}) {
                if (shared(part) instanceof JavaModel model) {
                    model.shadingType = before.get(model);
                }
            }
        }
    }

    /** The model that an object has for itself, since what is next to it changes it */
    private static com.jagex.graphics.Model shared(Object part) {
        return switch (part) {
            case StaticWall wall -> wall.model;
            case StaticLocation location -> location.model;
            case StaticGroundDecor decor -> decor.model;
            case null, default -> null;
        };
    }

    private static void shareLight() {
        for (int level = Static296.tileMinLevel; level < Static299.tileMaxLevel; level++) {
            for (int x = 0; x < Static619.tileMaxX; x++) {
                for (int z = 0; z < Static662.tileMaxZ; z++) {
                    Tile tile = Static334.activeTiles[level][x][z];
                    if (tile == null) {
                        continue;
                    }
                    if (tile.wall instanceof StaticWall wall && wall.copyNormals) {
                        Static535.method7148(wall, level, x, z, 1, 1);
                        if (tile.adjacentWall instanceof StaticWall other && other.copyNormals) {
                            Static535.method7148(other, level, x, z, 1, 1);
                            other.shareLight(0, false, null, 0, (byte) 126, 0, wall);
                            other.copyNormals = false;
                        }
                        wall.copyNormals = false;
                    }
                    for (PositionEntityNode node = tile.head; node != null; node = node.node) {
                        if (node.entity instanceof StaticLocation location && location.copyNormals) {
                            Static535.method7148(location, level, x, z, location.x2 + 1 - location.x1, location.z2 + 1 - location.z1);
                            location.copyNormals = false;
                        }
                    }
                    if (tile.groundDecor instanceof StaticGroundDecor decor && decor.copyNormals) {
                        Static453.shareLight(decor, level, x, z);
                        decor.copyNormals = false;
                    }
                }
            }
        }
    }

    /** The model of an object if it got light from what is next to it. All others can use the one that the client keeps for every object of their kind. */
    private void model(Triangles out, com.jagex.graphics.Model shared, Supplier<ModelAndShadow> usual, int x, int y, int z, int level, int number) {
        if (shared instanceof JavaModel model && model.vertexNormalsOffset != null) {
            model(out, model, x, y, z, level, number, Triangles.OBJECTS);
        } else {
            model(out, usual.get(), x, y, z, level, number);
        }
    }

    private void draw(Triangles out, Standing one, int first) {
        for (Object part : new Object[] {one.first, one.second}) {
            if (part != null) {
                try {
                    draw(out, one.placed, part, first);
                } catch (RuntimeException broken) {
                    // An object that the client cannot build is not shown
                }
            }
        }
    }

    private void draw(Triangles out, Land.Placed placed, Object part, int first) {
        int level = placed.level();
        int number = placed.number();
        switch (part) {
            case StaticWall wall -> model(out, wall.model, () -> wall.modelAndShadow(toolkit, UNLIT, false), wall.x - first, wall.y, wall.z - first, level, number);
            case StaticWallDecor decor -> model(out, decor.modelAndShadow(toolkit, UNLIT, false), decor.x + decor.offsetX - first, decor.y, decor.z + decor.offsetZ - first, level, number);
            case StaticGroundDecor decor -> model(out, decor.model, () -> decor.modelAndShadow(UNLIT, toolkit, false), decor.x - first, decor.y, decor.z - first, level, number);
            case StaticLocation location -> model(out, location.model, () -> location.modelAndShadow(toolkit, false, UNLIT), location.x - first, location.y, location.z - first, level, number);
            case DynamicWall wall -> moving(out, wall.entity, wall.x - first, wall.z - first, level, number);
            case DynamicWallDecor decor -> moving(out, decor.entity, decor.x + decor.offsetX - first, decor.z + decor.offsetZ - first, level, number);
            case DynamicGroundDecor decor -> moving(out, decor.entity, decor.x - first, decor.z - first, level, number);
            case DynamicLocation location -> moving(out, location.entity, location.x - first, location.z - first, level, number);
            default -> {
            }
        }
    }

    /** An object with an animation, or one that looks different for each player. It is drawn in the first pose of its animation. */
    private void moving(Triangles out, LocEntity entity, int x, int z, int level, int number) {
        Pose pose = pose(entity);
        if (pose == null) {
            return;
        }
        LocType type = pose.type;
        com.jagex.graphics.Ground floor = LocGround.floor(false, entity.virtualLevel);
        int y = floor.averageHeight(entity.entity.x, entity.entity.z);
        if (pose.model == null) {
            model(out, type.modelAndShadow(pose.rotation, entity.entity.z, entity.entity.x, floor, false, y, pose.shape, toolkit, null, UNLIT, LocGround.ceiling(false, entity.virtualLevel)), x, y, z, level, number);
            return;
        }
        // What bends with the ground cannot be moved by poses that are made on level ground
        boolean moves = type.hillchange == 0 || level(floor, type, entity.entity.x, entity.entity.z);
        if (moves) {
            out.mover(number, x, y, z, level, type.id, pose.shape, pose.rotation);
        }
        model(out, pose.model, x, y, z, level, number, moves ? Triangles.MOVING : Triangles.OBJECTS);
    }

    /** How an object with an animation stands. The model is null if nothing moves it now. */
    private record Pose(LocType type, int shape, int rotation, JavaModel model) {
    }

    /** Null if there is nothing to see */
    private Pose pose(LocEntity entity) {
        LocType own = LocTypeList.instance.list(entity.id);
        LocType type = own.multiloc == null ? own : own.getMultiLoc(TimedVarDomain.instance);
        if (type == null) {
            return null;
        }
        boolean diagonal = entity.shape == LocShapes.CENTREPIECE_DIAGONAL;
        int shape = diagonal ? LocShapes.CENTREPIECE_STRAIGHT : entity.shape;
        int rotation = diagonal ? entity.rotation + 4 : entity.rotation;
        SequenceAnimator animator = animator(sequence(type));
        com.jagex.graphics.Ground floor = LocGround.floor(false, entity.virtualLevel);
        // Without a pose the parts of some models are not in their places, such as the flames of a torch
        return new Pose(type, shape, rotation, animator == null ? null : (JavaModel) type.wallModel(rotation, entity.entity.z, shape, entity.entity.x, LocGround.ceiling(false, entity.virtualLevel), animator, toolkit, floor, null, UNLIT, floor.averageHeight(entity.entity.x, entity.entity.z)));
    }

    /** Whether the ground is level under an object */
    private static boolean level(com.jagex.graphics.Ground floor, LocType type, int x, int z) {
        int far = Math.max(type.width, type.length) * 256;
        int height = floor.averageHeight(x, z);
        for (int i = -1; i <= 1; i++) {
            for (int j = -1; j <= 1; j++) {
                if (floor.averageHeight(x + i * far, z + j * far) != height) {
                    return false;
                }
            }
        }
        return true;
    }

    private void model(Triangles out, ModelAndShadow built, int x, int y, int z, int level, int number) {
        if (built != null && built.model != null) {
            model(out, (JavaModel) built.model, x, y, z, level, number, Triangles.OBJECTS);
        }
    }

    /** Adds a model as the hardware renderers of the client draw it */
    private void model(Triangles out, JavaModel model, int x, int y, int z, int level, int number, int kind) {
        model.calculateNormals();
        boolean[] replaced = new boolean[model.faceCount];
        if (model.billboardFaces != null) {
            for (var billboard : model.billboardFaces) {
                if (billboard.hideFace) {
                    replaced[billboard.face] = true;
                }
            }
        }
        float[] normal = new float[3];
        for (int face : GlFaceOrder.of(model, textures)) {
            int alpha = model.faceAlpha == null ? 0 : model.faceAlpha[face] & 0xFF;
            int shading = model.shadingType == null ? 0 : model.shadingType[face];
            int texture = model.faceTextures == null || model.faceTextures[face] == -1 ? -1 : model.faceTextures[face] & 0xFFFF;
            TextureMetrics metrics = texture == -1 ? null : textures.getMetrics(texture);
            if (replaced[face] || alpha == HIDDEN_ALPHA || alpha == SMEAR_ALPHA || shading == 2 || texture != -1 && (shading > 1 || metrics.skipFaces) || shading > 3) {
                continue;
            }
            boolean textured = texture != -1 && textures.textureAvailable(texture);
            int light = model.WA();
            int rgb = shading == 3 ? 0 : GlTint.untextured(model.faceColour[face] & 0xFFFF, light);
            if (textured) {
                rgb = GlTint.textured(rgb, light, metrics);
            }
            int pass = textured && metrics.alphaBlendMode == BLENDED || alpha != 0 && !(textured && metrics.alphaBlendMode == CUT_OUT) ? Triangles.SEE_THROUGH : Triangles.SOLID;
            float[] us = textured ? coordinates(model.texCoordU[face]) : null;
            float[] vs = textured ? coordinates(model.texCoordV[face]) : null;
            out.begin(level, kind, pass, textured ? texture : -1);
            for (int corner = 0; corner < 3; corner++) {
                int vertex = (corner == 0 ? model.faceA[face] : corner == 1 ? model.faceB[face] : model.faceC[face]) & 0xFFFF;
                normal(model, face, vertex, shading, normal);
                out.corner(x + model.vertexX[vertex], y + model.vertexY[vertex], z + model.vertexZ[vertex], normal[0], normal[1], normal[2], rgb, 255 - alpha,
                    textured ? us[corner] : 0, textured ? vs[corner] : 0, number);
            }
        }
    }

    /** Some textures lie on their face in a way that has no numbers. The client then reads their first dot. */
    private static float[] coordinates(float[] corners) {
        return Float.isFinite(corners[0]) && Float.isFinite(corners[1]) && Float.isFinite(corners[2]) ? corners : new float[3];
    }

    /** Its length says how much of the sun a corner gets, as the client hands it to the hardware: faces that look away from each other cancel out */
    private static void normal(JavaModel model, int face, int vertex, int shading, float[] out) {
        float x = 0;
        float y = 0;
        float z = 0;
        float gain = 0;
        if (shading == 0) {
            var shared = model.vertexNormalsOffset == null ? null : model.vertexNormalsOffset[vertex];
            var sum = shared == null ? model.vertexNormals[vertex] : shared;
            int count = sum.magnitude & 0xFF;
            x = sum.x;
            y = sum.y;
            z = sum.z;
            gain = count == 0 ? 2.0F / model.contrast : 3.0F / (model.contrast * count);
        } else if (model.faceNormals != null && model.faceNormals[face] != null) {
            var flat = model.faceNormals[face];
            x = flat.x;
            y = flat.y;
            z = flat.z;
            gain = 2.0F / model.contrast;
        }
        out[0] = x * gain;
        out[1] = y * gain;
        out[2] = z * gain;
    }

    // ---------------------------------------------------------------------------------------------------------------- ground

    /**
     * Adds the tiles in the middle of a ground.
     *
     * @param worldX the tile of the world that the ground starts at, which says how the textures lie on it
     */
    private void ground(Triangles out, JavaGround ground, RecordingGround recorded, int level, boolean underwater, int worldX, int worldY) {
        if (ground.genericBlendedTiles == null) {
            return;
        }
        for (int x = margin; x < margin + CHUNK; x++) {
            for (int z = margin; z < margin + CHUNK; z++) {
                JavaGenericBlendedTile tile = ground.genericBlendedTiles[x][z];
                if (tile == null || recorded.hsl(x, z) == null) {
                    continue;
                }
                for (int face = 0; face < tile.faceCount; face++) {
                    // The first corner of a hole has no colour
                    if ((tile.vertexColours[face * 3] & 0xFFFFFF) != 0) {
                        face(out, ground, recorded, tile, x, z, face * 3, level, underwater, worldX, worldY);
                    }
                }
            }
        }
    }

    /**
     * Where floors meet, the corners of a face have different textures. The client fades one into the other. That takes one face for each
     * texture, the first of them solid and the others over it, seen at the corners that have their texture.
     */
    private void face(Triangles out, JavaGround ground, RecordingGround recorded, JavaGenericBlendedTile tile, int x, int z, int a, int level, boolean underwater, int worldX, int worldY) {
        int kind = underwater ? Triangles.BED : Triangles.GROUND;
        boolean all = true;
        boolean fades = tile.vertexColours[a] >>> 24 == 255;
        for (int corner = a; corner < a + 3; corner++) {
            int texture = texture(tile, corner);
            all &= texture != -1 && textures.textureAvailable(texture);
            fades &= texture != -1 && textures.getMetrics(texture).alphaBlendMode != BLENDED;
        }
        boolean same = same(tile, a, a + 1) && same(tile, a, a + 2);
        int first = same ? all ? texture(tile, a) : -1 : all ? texture(tile, a) : -1;
        boolean water = first != -1 && ground.isWaterEffect(textures.getMetrics(first).effectType);
        boolean clear = first != -1 && textures.getMetrics(first).alphaBlendMode == BLENDED;
        layer(out, ground, recorded, tile, x, z, a, level, kind, water || clear ? Triangles.SEE_THROUGH : Triangles.SOLID, first, tile.vertexSizes[a], -1, worldX, worldY);
        if (same || !all || !fades) {
            return;
        }
        for (int corner = a + 1; corner < a + 3; corner++) {
            if (!same(tile, a, corner) && !(corner == a + 2 && same(tile, a + 1, corner))) {
                layer(out, ground, recorded, tile, x, z, a, level, kind, Triangles.FADED, texture(tile, corner), tile.vertexSizes[corner], corner, worldX, worldY);
            }
        }
    }

    private static int texture(JavaGenericBlendedTile tile, int corner) {
        return tile.vertexSizes[corner] == 0 ? -1 : tile.vertexTextures[corner];
    }

    private static boolean same(JavaGenericBlendedTile tile, int a, int b) {
        return texture(tile, a) == texture(tile, b) && tile.vertexSizes[a] == tile.vertexSizes[b];
    }

    /** @param like the corner whose texture this is, which is only seen at the corners that are like it. -1 for all of them. */
    private void layer(Triangles out, JavaGround ground, RecordingGround recorded, JavaGenericBlendedTile tile, int x, int z, int a, int level, int kind, int pass,
                       int texture, int size, int like, int worldX, int worldY) {
        TextureMetrics metrics = texture == -1 ? null : textures.getMetrics(texture);
        int[] colours = recorded.hsl(x, z);
        int[] depths = kind == Triangles.BED ? recorded.waterDepths(x, z) : null;
        RecordingGround.Water over = sea == null ? RecordingGround.Water.NONE : sea.water(x, z);
        // The ripples on the water are larger than its texture
        int around = metrics != null && isWater(metrics.effectType) ? size * RIPPLES : size;
        out.begin(level, kind, pass, texture);
        for (int corner = a; corner < a + 3; corner++) {
            int inX = tile.verticesX[corner];
            int inZ = tile.verticesZ[corner];
            int light = groundLight(recorded, x, z, inX, inZ);
            int rgb = GlTint.untextured(colours[corner] & 0xFFFF, light);
            if (metrics != null && !isWater(metrics.effectType)) { // the client leaves out the grey of deep water
                rgb = GlTint.textured(rgb, light, metrics);
            }
            float u = texture == -1 ? 0 : along(worldX + x, inX, size, around);
            float v = texture == -1 ? 0 : along(worldY + z, inZ, size, around);
            slope(ground, x, z, inX, inZ);
            out.corner((x - margin) * 512 + inX, tile.verticesY[corner], (z - margin) * 512 + inZ, slope[0], slope[1], slope[2], rgb,
                like == -1 || same(tile, like, corner) ? 255 : 0, u, v, depths != null || around != size ? over.colour() & 0xFFFFFF : 0, depths == null ? 0 : sunk(depths[corner], over));
        }
    }

    /** How far what is under water has the colour of the water, as UnderwaterEffect reckons it. The page makes a ramp of it. */
    private static float sunk(int depth, RecordingGround.Water over) {
        float whole = over.depth() == 0 ? 0 : (float) depth / over.depth();
        return Math.max(0, Math.min(1, whole + over.bias() / 255.0F));
    }

    /** Where a texture is on the ground. Whole pictures are taken off, since only what is left can be seen, and small numbers are more exact. */
    private static float along(int tile, int in, int size, int around) {
        long start = tile * 512L;
        long piece = (tile & -CHUNK) * 512L;
        return (float) (start - Math.floorDiv(piece, (long) around) * around + in) / size;
    }

    /** The ground under the water of the piece that is being built, or null. The client tells only that what colour the water has. */
    private RecordingGround sea;

    private final float[] slope = new float[3];
    private final float[] corner = new float[3];

    /** The client lights each corner of a tile by the slope between its neighbours, and mixes the four for what is between them */
    private void slope(JavaGround ground, int x, int z, int inX, int inZ) {
        float east = inX / 512.0F;
        float north = inZ / 512.0F;
        slope[0] = slope[1] = slope[2] = 0;
        for (int i = 0; i < 4; i++) {
            cornerSlope(ground.tileHeights, x + (i & 1), z + (i >> 1));
            float share = ((i & 1) == 0 ? 1 - east : east) * ((i >> 1) == 0 ? 1 - north : north);
            slope[0] += corner[0] * share;
            slope[1] += corner[1] * share;
            slope[2] += corner[2] * share;
        }
        unit(slope);
    }

    private void cornerSlope(int[][] heights, int x, int z) {
        corner[0] = heights[Math.min(x + 1, heights.length - 1)][z] - heights[Math.max(x - 1, 0)][z];
        corner[1] = -1024;
        corner[2] = heights[x][Math.min(z + 1, heights[x].length - 1)] - heights[x][Math.max(z - 1, 0)];
        unit(corner);
    }

    private static void unit(float[] vector) {
        float length = (float) Math.sqrt(vector[0] * vector[0] + vector[1] * vector[1] + vector[2] * vector[2]);
        vector[0] /= length;
        vector[1] /= length;
        vector[2] /= length;
    }

    // ---------------------------------------------------------------------------------------------------------------- one thing alone

    /** Level ground with nothing on it but one object. Decoration on a wall needs no wall here, it gets the usual distance. */
    private record Alone(Placed object) implements Land {
        @Override public int worldX() { return 0; }
        @Override public int worldY() { return 0; }
        @Override public int underlay(int level, int x, int y) { return 0; }
        @Override public int overlay(int level, int x, int y) { return 0; }
        @Override public int shape(int level, int x, int y) { return 0; }
        @Override public int rotation(int level, int x, int y) { return 0; }
        @Override public int flags(int level, int x, int y) { return 0; }
        @Override public int height(int level, int x, int y) { return -960 * level; }
        @Override public List<Placed> objects(int fromX, int fromY, int toX, int toY) { return List.of(object); }
        @Override public int[] sun(int x, int y) { return null; }
        @Override public Bed bed(int fromX, int fromY, int toX, int toY) { return null; }
    }

    @Override
    public byte[] object(int id, int shape, int rotation) {
        return chunk(new Alone(new Land.Placed(1, id, shape, rotation, 0, 0, 0)), 0, 0);
    }

    @Override
    public byte[] npc(int id) {
        Triangles out = new Triangles(textures);
        NPCType type = npcs.list(id);
        if (type.multinpcs != null) {
            type = type.getMultiNPC(TimedVarDomain.instance);
        }
        if (type != null && type.models != null && type.models.length > 0) {
            JavaModel model = null;
            int stands = type.basId == -1 ? -1 : stances.list(type.basId).ready;
            if (stands != -1) {
                try {
                    SequenceAnimator animator = new SequenceAnimator(stands);
                    if (animator.show(0)) {
                        model = npc(type, animator);
                    }
                } catch (RuntimeException broken) {
                    // It is drawn without its stance
                }
            }
            if (model == null) {
                model = npc(type, null);
                if (model != null && (type.scaleH != 128 || type.scaleV != 128)) {
                    model.O(type.scaleH, type.scaleV, type.scaleH);
                }
            }
            if (model != null) {
                model(out, model, 0, 0, 0, 0, 1, Triangles.OBJECTS);
            }
        }
        return out.finish();
    }

    private NPCType shown(int id) {
        NPCType type = npcs.list(id);
        return type.multinpcs == null ? type : type.getMultiNPC(TimedVarDomain.instance);
    }

    /** The animation of a movement, or -1. Who cannot run walks, as in the client. */
    private int sequence(NPCType type, int stance, int way) {
        int id = stance != -1 ? stance : type.basId;
        if (id == -1) {
            return -1;
        }
        BASType moves = stances.list(id);
        return way == STAND ? moves.ready : way == RUN && moves.run != -1 ? moves.run : moves.walk;
    }

    @Override
    public byte[] npcPoses(int id, int stance, int way) {
        NPCType type = shown(id);
        int sequence = type == null ? -1 : sequence(type, stance, way);
        return poses(sequence, false, animator -> npc(type, animator));
    }

    @Override
    public byte[] objectPoses(int id, int shape, int rotation) {
        LocType type = LocTypeList.instance.list(id);
        chunk(new Alone(new Land.Placed(1, id, 10, 0, 0, 0, 0)), 0, 0); // for level ground under it
        int middle = MARGIN * 512 + 256;
        com.jagex.graphics.Ground floor = LocGround.floor(false, 0);
        com.jagex.graphics.Ground ceiling = LocGround.ceiling(false, 0);
        return poses(sequence(type), type.randomanimframe, animator ->
            (JavaModel) type.wallModel(rotation, middle, shape, middle, ceiling, animator, toolkit, floor, null, UNLIT, floor.averageHeight(middle, middle)));
    }

    /** The animation that an object has most of the time, or -1 */
    private static int sequence(LocType type) {
        int best = -1;
        for (int i = 0; type.anim != null && i < type.anim.length; i++) {
            if (type.anim[i] != -1 && (best == -1 || type.anim_weight != null && type.anim_weight[i] > type.anim_weight[best])) {
                best = i;
            }
        }
        return best == -1 ? -1 : type.anim[best];
    }

    /** The first moment of the part of a sequence that is repeated, or null if it cannot be shown */
    private static SequenceAnimator animator(int sequence) {
        try {
            SequenceAnimator animator = sequence == -1 ? null : new SequenceAnimator(sequence);
            return animator != null && animator.sequence() != null && animator.sequence().frames != null && animator.show(first(animator)) ? animator : null;
        } catch (RuntimeException broken) {
            return null;
        }
    }

    /** What comes before the part that is repeated is only seen once */
    private static int first(SequenceAnimator animator) {
        int frames = animator.sequence().frameDurations.length;
        int again = animator.sequence().loopOffset;
        return again > 0 && again < frames ? frames - again : 0;
    }

    private byte[] poses(int sequence, boolean random, Function<SequenceAnimator, JavaModel> build) {
        ByteBuffer none = ByteBuffer.allocate(16);
        SequenceAnimator animator = animator(sequence);
        if (animator == null) {
            return none.array();
        }
        int[] frames = animator.sequence().frameDurations;
        int first = first(animator);
        int cycles = 0;
        for (int frame = first; frame < frames.length; frame++) {
            cycles += frames[frame];
        }
        if (cycles == 0) {
            return none.array();
        }
        int step = Math.max(SMOOTH, (cycles + MOST_POSES - 1) / MOST_POSES);
        List<byte[]> poses = new ArrayList<>();
        int size = 16;
        int frame = first;
        int begun = 0;
        for (int at = 0; at < cycles; at += step) {
            while (at - begun >= frames[frame]) {
                begun += frames[frame++];
            }
            if (!animator.show(frame)) {
                return none.array();
            }
            animator.frameOffset = at - begun; // on its way to the next frame, as the client shows it
            Triangles out = new Triangles(textures);
            JavaModel model = build.apply(animator);
            if (model == null) {
                return none.array();
            }
            model(out, model, 0, 0, 0, 0, 1, Triangles.OBJECTS);
            byte[] pose = out.finish();
            poses.add(pose);
            size += 4 + pose.length;
        }
        ByteBuffer all = ByteBuffer.allocate(size).order(ByteOrder.LITTLE_ENDIAN);
        all.putInt(poses.size()).putInt(step).putInt(cycles).putInt(random ? 1 : 0);
        for (byte[] pose : poses) {
            all.putInt(pose.length).put(pose);
        }
        return all.array();
    }

    private JavaModel npc(NPCType type, SequenceAnimator animator) {
        return (JavaModel) type.getModel(null, toolkit, stances, null, 0, null, null, animator, 0x10000, null);
    }

    // ---------------------------------------------------------------------------------------------------------------- what there is

    @Override
    public ObjectInfo objectInfo(int id) {
        LocType type = LocTypeList.instance.list(id);
        LocType shown = type;
        if (type.multiloc != null) {
            LocType first = type.getMultiLoc(TimedVarDomain.instance);
            shown = first == null ? type : first;
        }
        int[] shapes = new int[shown.modelShapes == null ? 0 : shown.modelShapes.length];
        for (int i = 0; i < shapes.length; i++) {
            shapes[i] = shown.modelShapes[i];
        }
        return new ObjectInfo(id, "null".equals(type.name) ? shown.name : type.name, type.width, type.length, shapes, shown.ops, type.blockwalk != 0, shown.hasAnimations());
    }

    @Override
    public List<String[]> objectValues(int id) {
        LocType type = LocTypeList.instance.list(id);
        List<String[]> values = new ArrayList<>();
        for (Field field : LocType.class.getFields()) {
            if (Modifier.isStatic(field.getModifiers()) || field.getType() == LocTypeList.class) {
                continue;
            }
            try {
                Object value = field.get(type);
                if (type.modelBase != 0 && type.models != null && field.getName().equals("models")) {
                    value = Arrays.stream(type.models).map(some -> Arrays.stream(some).map(more::model).toArray()).toArray(int[][]::new);
                }
                if (value instanceof IterableHashTable table) {
                    for (Node node = table.first(); node != null; node = table.next()) {
                        values.add(new String[] {"param " + node.key, node instanceof IntNode number ? String.valueOf(number.value) : node instanceof StringNode text ? text.value : ""});
                    }
                    continue;
                }
                String all = value == null || !value.getClass().isArray() ? String.valueOf(value) : Arrays.deepToString(new Object[] {value});
                values.add(new String[] {field.getName(), value != null && value.getClass().isArray() ? all.substring(2, all.length() - 2) : all});
            } catch (IllegalAccessException e) {
                throw new IllegalStateException(e);
            }
        }
        values.sort((a, b) -> a[0].compareToIgnoreCase(b[0]));
        return values;
    }

    @Override
    public NpcInfo npcInfo(int id) {
        NPCType type = npcs.list(id);
        return new NpcInfo(id, type.name, type.size, type.combatLevel, type.op, type.models != null && type.models.length > 0, type.displayOnMiniMap && type.interactive);
    }

    /** Of the textures of floors: their colour on the whole */
    private final java.util.Map<Integer, int[]> average = new java.util.HashMap<>();

    @Override
    public List<Floor> underlays() {
        List<Floor> floors = new ArrayList<>();
        for (int id : ids(1)) {
            FloorUnderlayType type = FloorUnderlayTypeList.instance.list(id);
            int texture = usable(type.texture);
            floors.add(new Floor(id, type.colour, tint(type.colour, texture), texture, type.size, false, true, type.colour));
        }
        return floors;
    }

    /** The colour of a texture in a tint, on the whole, in the light of the sun */
    private int seen(int texture, int tint) {
        int[] own = average.computeIfAbsent(texture, id -> {
            byte[] dots = texture(id).dots();
            int[] all = new int[3];
            for (int i = 0; i < dots.length; i++) {
                if (i % 4 != 3) {
                    all[i % 4] += dots[i] & 0xFF;
                }
            }
            return Arrays.stream(all).map(sum -> sum / (dots.length / 4)).toArray();
        });
        int rgb = 0;
        for (int i = 0; i < 3; i++) {
            rgb = rgb << 8 | Math.min(255, Math.round(own[i] * (tint >> 16 - i * 8 & 0xFF) / 255F * 1.65F));
        }
        return Math.max(1, rgb); // 0 would be no floor
    }

    private int tint(int rgb, int texture) {
        return texture == -1 ? 0xFFFFFF : GlTint.textured(rgb, GROUND_LIGHT, textures.getMetrics(texture)) & 0xFFFFFF;
    }

    @Override
    public List<Floor> overlays() {
        List<Floor> floors = new ArrayList<>();
        for (int id : ids(4)) {
            FloorOverlayType type = FloorOverlayTypeList.instance.list(id);
            int texture = usable(type.texture);
            boolean water = texture != -1 && isWater(textures.getMetrics(texture).effectType);
            int hsl = type.blendColour != -1 ? type.blendColour : texture != -1 ? textures.getMetrics(texture).averageColour : type.colour;
            int rgb = hsl == -1 ? -1 : com.jagex.math.ColourUtils.HSL_TO_RGB[hsl & 0xFFFF];
            int own = type.colour == -1 ? 0xFFFFFF : GlTint.untextured(type.colour & 0xFFFF, GROUND_LIGHT);
            int tint = tint(own, texture);
            floors.add(new Floor(id, rgb, tint, texture, type.size, water, type.blendable, texture == -1 || water ? rgb : seen(texture, tint)));
        }
        return floors;
    }

    @Override
    public String placeName(int element) {
        return elements.list(element).text;
    }

    /** The effects of the client that are water, see JavaGround.isWaterEffect */
    private static boolean isWater(int effect) {
        return effect == 4 || effect == 8 || effect == 9;
    }

    private int usable(int texture) {
        return texture != -1 && textures.textureAvailable(texture) ? texture : -1;
    }

    /** The files of one of the lists of settings */
    private int[] ids(int group) {
        return configs.fileIds(group);
    }

    private final js5 configs;

    @Override
    public byte[] ripples() {
        byte[] ripples = new GlRippleNoiseTexture().generate();
        byte[] flow = new GlFlowNoiseTexture().generate();
        for (int i = 1; i < ripples.length; i += 2) {
            ripples[i] = flow[i];
        }
        return ripples;
    }

    @Override
    public byte[] mirror() {
        int[] sides = MapDefaults.skyboxes;
        if (sides == null || Arrays.stream(sides).anyMatch(id -> !textures.textureAvailable(id))) {
            return new byte[0];
        }
        int size = Arrays.stream(sides).map(id -> textures.getMetrics(id).small ? 64 : 128).max().orElseThrow();
        ByteBuffer out = ByteBuffer.allocate(sides.length * size * size * 3);
        for (int id : sides) {
            for (int dot : textures.rgbOutput(size, false, size, id, 1.0F)) {
                out.put((byte) (dot >> 16)).put((byte) (dot >> 8)).put((byte) dot);
            }
        }
        return out.array();
    }

    @Override
    public Lights lights() {
        if (EnvironmentLight.noise == null) {
            EnvironmentLight.initNoise();
        }
        LightTypeList list = new LightTypeList(ModeGame.RUNESCAPE, LANGUAGE, configs);
        List<int[]> types = new ArrayList<>();
        for (int id = 0; id < configs.fileLimit(Js5ConfigGroup.LIGHTTYPE); id++) {
            LightType type = list.list(id);
            types.add(new int[] {type.pattern, type.frequency, type.amplitude, type.ambient});
        }
        return new Lights(ColourUtils.HSL_TO_RGB.clone(), EnvironmentLight.noise.clone(), types);
    }

    @Override
    public Texture texture(int id) {
        if (id < 0 || !textures.textureAvailable(id)) {
            return null;
        }
        TextureMetrics metrics = textures.getMetrics(id);
        int size = metrics.small ? 64 : 128;
        int[] dots = textures.argbOutput(0.7F, id, size, size);
        byte[] bytes = new byte[size * size * 4];
        for (int i = 0; i < size * size; i++) {
            int dot = dots[i];
            int alpha = metrics.alphaBlendMode == BLENDED || metrics.effectType == SHINES || metrics.effectType == MIRRORS ? dot >>> 24 : metrics.alphaBlendMode == CUT_OUT && dot == 0 ? 0 : 255;
            bytes[i * 4] = (byte) (dot >> 16);
            bytes[i * 4 + 1] = (byte) (dot >> 8);
            bytes[i * 4 + 2] = (byte) dot;
            bytes[i * 4 + 3] = (byte) alpha;
        }
        return new Texture(size, bytes, metrics.speedU, metrics.speedV, metrics.effectType, metrics.effectParam1 & 0xFF, metrics.colourOp == ADDED);
    }

    /** The options of a player with all details on. They are made without their constructor, which looks for the graphics card. */
    private static ClientOptions options() {
        try {
            var field = Unsafe.class.getDeclaredField("theUnsafe");
            field.setAccessible(true);
            ClientOptions options = (ClientOptions) ((Unsafe) field.get(null)).allocateInstance(ClientOptions.class);
            options.animateBackground = new AnimateBackgroundOption(1, options);
            options.textures = new TextureQuality(1, options);
            options.groundDecor = new GroundDecorOption(1, options);
            options.groundBlending = new GroundBlendingOption(1, options);
            options.hardShadows = new HardShadowsOption(0, options);
            options.lightDetail = new LightDetailOption(0, options);
            options.waterDetail = new WaterDetailOption(2, options);
            options.backgroundSoundVolume = new VolumeOption(0, options);
            return options;
        } catch (ReflectiveOperationException e) {
            throw new IllegalStateException(e);
        }
    }
}
