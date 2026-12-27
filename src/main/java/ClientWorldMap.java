import com.jagex.core.datastruct.key.Deque;
import com.jagex.core.datastruct.key.Node;
import com.jagex.game.runetek6.client.GameShell;
import com.jagex.game.runetek6.config.flotype.FloorOverlayTypeList;
import com.jagex.game.runetek6.config.flutype.FloorUnderlayTypeList;
import com.jagex.game.runetek6.config.loctype.LocTypeList;
import com.jagex.game.runetek6.config.meltype.MapElementType;
import com.jagex.game.runetek6.config.meltype.MapElementTypeList;
import com.jagex.game.runetek6.config.msitype.MSITypeList;
import com.jagex.game.runetek6.config.vartype.TimedVarDomain;
import com.jagex.graphics.FontMetrics;
import com.jagex.graphics.Fonts;
import com.jagex.js5.js5;
import java.awt.Canvas;
import java.awt.Font;
import java.awt.Image;
import java.awt.image.BufferedImage;
import java.lang.reflect.InvocationTargetException;
import java.util.ArrayList;
import java.util.List;
import org.redrune.maps.Scene;

/**
 * The world map window of the game, drawn by the class of the client that does it there. What this has of its own is the order in which
 * WorldMap.load does things, without a player and in one go.
 */
final class ClientWorldMap {

    /** How far a name or the sign of a place can reach out of the piece of the map that it stands on, in tiles */
    private static final int REACH = 512;

    private final js5 maps;
    private final JavaToolkit toolkit;
    private final MapElementTypeList elements;
    private final boolean hasNames;

    /** The area that the client has in its fields now */
    private int loaded = -1;

    ClientWorldMap(js5 maps, js5 metrics, js5 sprites, JavaToolkit toolkit, MapElementTypeList elements) {
        this.maps = maps;
        this.toolkit = toolkit;
        this.elements = elements;
        int small = sprites.getgroupid("p11_full");
        hasNames = metrics != null && small != -1;
        WorldMap.init(maps, FloorOverlayTypeList.instance, FloorUnderlayTypeList.instance, LocTypeList.instance, elements, MSITypeList.instance, TimedVarDomain.instance);
        if (hasNames) {
            Fonts.p11Metrics = FontMetrics.loadGroup(metrics, small);
            letters();
        }
    }

    private void letters() {
        Canvas before = GameShell.canvas;
        GameShell.canvas = new Paper();
        try {
            WorldMap.font11 = letters(11);
            WorldMap.font12 = letters(12);
            WorldMap.font14 = letters(14);
            WorldMap.font17 = letters(17);
            WorldMap.font19 = letters(19);
            WorldMap.font22 = letters(22);
            WorldMap.font26 = letters(26);
            WorldMap.font30 = letters(30);
        } finally {
            GameShell.canvas = before;
        }
    }

    private WorldMapFont letters(int size) {
        return new WorldMapFont(toolkit, size, true, GameShell.canvas);
    }

    /** The client makes its letters in the window of the game, and there is none here */
    private static final class Paper extends Canvas {

        @Override
        public Image createImage(int width, int height) {
            return new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        }

        @Override
        public java.awt.FontMetrics getFontMetrics(Font font) {
            return new BufferedImage(1, 1, BufferedImage.TYPE_INT_RGB).createGraphics().getFontMetrics(font);
        }
    }

    List<Scene.WorldArea> areas() {
        List<Scene.WorldArea> areas = new ArrayList<>();
        for (Node node = WorldMap.areas.first(); node != null; node = WorldMap.areas.next()) {
            WorldMapArea area = (WorldMapArea) node;
            if (!area.aBoolean354 || !maps.groupExists(area.file)) { // the window of the game does not show those either
                continue;
            }
            List<int[]> parts = new ArrayList<>();
            for (Node one = area.chunks.first(); one != null; one = area.chunks.next()) {
                WorldMapChunk part = (WorldMapChunk) one;
                parts.add(new int[] {part.level, part.sourceX1, part.sourceZ1, part.sourceX2, part.sourceZ2, part.displayX1, part.displayZ1});
            }
            int x = area.chunkMinX >> 6 << 6;
            int y = area.chunkMinZ >> 6 << 6;
            areas.add(new Scene.WorldArea(area.id, area.name, x, y, (area.chunkMaxX >> 6 << 6) - x + 64, (area.chunkMaxZ >> 6 << 6) - y + 64, area.origin >> 14 & 0x3FFF, area.origin & 0x3FFF, parts));
        }
        return areas;
    }

    private void load(int id) {
        if (loaded == id) {
            return;
        }
        loaded = -1;
        WorldMapArea area = WorldMap.getArea(id);
        if (area == null) {
            throw new IllegalArgumentException("There is no world map " + id);
        }
        WorldMap.setArea(id);
        WorldMap.areaX = area.chunkMinX >> 6 << 6;
        WorldMap.areaZ = area.chunkMinZ >> 6 << 6;
        WorldMap.areaWidth = (area.chunkMaxX >> 6 << 6) - WorldMap.areaX + 64;
        WorldMap.areaHeight = (area.chunkMaxZ >> 6 << 6) - WorldMap.areaZ + 64;
        try {
            var numbers = WorldMap.class.getDeclaredMethod("loadOsrsIds");
            numbers.setAccessible(true);
            numbers.invoke(null);
        } catch (InvocationTargetException e) {
            throw new IllegalStateException("The world map " + area.name + " could not be read: " + e.getCause(), e);
        } catch (ReflectiveOperationException e) {
            throw new IllegalStateException("The client has changed: " + e, e);
        }
        WorldMap.allocateBuffers();
        // The client makes its colours a bit different each time that it starts. These are the ones in the middle.
        WorldMap.initOverlayColours(toolkit.textureSource, 0, 0);
        WorldMap.elements.clear();
        WorldMap.decodeArea(toolkit, 0, 0);
        String more = area.file + "_staticelements";
        WorldMap.staticElements = maps.groupExists(more) ? MapElementList.load(true, maps, more) : new MapElementList(0);
        WorldMap.loadStaticElements();
        WorldMap.boundedEntries = new Deque();
        loaded = id;
    }

    List<Scene.WorldName> names(int id) {
        load(id);
        List<Scene.WorldName> names = new ArrayList<>();
        for (Node node = WorldMap.elements.first(); node != null; node = WorldMap.elements.next()) {
            MapElementListEntry entry = (MapElementListEntry) node;
            MapElementType type = elements.list(entry.id);
            if (WorldMap.isEnabled(type) && type.text != null) {
                names.add(new Scene.WorldName(type.text.replace("<br>", " "), entry.x + WorldMap.areaX, entry.z + WorldMap.areaZ, type.textSize, type.textColour & 0xFFFFFF));
            }
        }
        return names;
    }

    /** See Scene.worldMap */
    int[] draw(int id, int x, int y, int tiles, int dots, boolean names) {
        load(id);
        if (dots == 1) { // the game does not go that far away
            return half(draw(id, x, y, tiles, 2, false), tiles);
        }
        int side = tiles * dots;
        WorldMap.tileSize = dots;
        WorldMap.tileShapes = Static640.createTileShapeMasks(dots);
        WorldMap.currentZoom = dots * 2;
        JavaRgbSprite picture = (JavaRgbSprite) toolkit.createSprite(side, side, false);
        toolkit.swapSurface(new JavaOffscreenSurface(toolkit, picture, new JavaDepthBuffer(side, side)));
        try {
            toolkit.la();
            toolkit.GA(0xFF000000);
            WorldMap.setView(x, y, x + tiles, y + tiles, 0, 0, side, side);
            WorldMap.drawTiles(toolkit);
            if (names && hasNames) {
                write(dots << 16);
            }
        } finally {
            toolkit.restoreSurface();
        }
        return picture.pixels;
    }

    /** As WorldMap.renderElements does it, but it leaves out what is too far away for its numbers */
    private void write(int scale) {
        for (Node node = WorldMap.elements.first(); node != null; node = WorldMap.elements.next()) {
            MapElementListEntry entry = (MapElementListEntry) node;
            if (entry.x < WorldMap.viewX1 - REACH || entry.x > WorldMap.viewX2 + REACH || entry.z < WorldMap.viewZ1 - REACH || entry.z > WorldMap.viewZ2 + REACH) {
                continue;
            }
            MapElementType type = elements.list(entry.id);
            if (WorldMap.isEnabled(type)) {
                WorldMap.positionElement(toolkit, entry, scale, scale);
                WorldMap.renderElement(toolkit, type, entry);
            }
        }
        WorldMap.boundedEntries.clear();
    }

    private static int[] half(int[] dots, int side) {
        int[] out = new int[side * side];
        for (int y = 0; y < side; y++) {
            for (int x = 0; x < side; x++) {
                int at = y * 4 * side + x * 2;
                int[] four = {dots[at], dots[at + 1], dots[at + side * 2], dots[at + side * 2 + 1]};
                int rgb = 0;
                for (int shift = 0; shift <= 16; shift += 8) {
                    int sum = 2;
                    for (int one : four) {
                        sum += one >> shift & 0xFF;
                    }
                    rgb |= sum >> 2 << shift;
                }
                out[y * side + x] = rgb;
            }
        }
        return out;
    }
}
