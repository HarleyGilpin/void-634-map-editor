import com.jagex.core.io.Packet;
import com.jagex.core.stringtools.general.StringTools;
import com.jagex.js5.Js5Archive;
import com.jagex.js5.Js5Index;
import com.jagex.js5.ResourceProvider;
import com.jagex.js5.js5;
import org.redrune.maps.AreaFile;
import org.redrune.maps.Settings;
import org.redrune.osrs.Cache;
import org.redrune.osrs.ClientCache;

import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Objects;

/** Gives the client the maps of the world map window the way it knows them, from a cache that has longer numbers in them, see {@link AreaFile} */
final class ClientAreas extends ResourceProvider {

    private static final int ARCHIVE = Js5Archive.WORLDMAPDATA;

    private final Cache cache;
    private final Js5Index index;

    private ClientAreas(Cache cache) {
        this.cache = cache;
        byte[] raw = cache.raw(Js5Archive.ARCHIVESET, ARCHIVE);
        this.index = new Js5Index(raw, Packet.getcrc(raw.length, raw), null);
    }

    static js5 open(Cache cache) {
        ClientAreas areas = new ClientAreas(cache);
        Collection<Integer> groups = cache.table(ARCHIVE).getGroups().keySet();
        boolean isLong = AreaFile.INSTANCE.isLong(kotlin.collections.CollectionsKt.asSequence(groups.stream().map(areas::area).filter(Objects::nonNull).toList()));
        return isLong ? new js5(areas, false, 1) : ClientCache.open(cache, ARCHIVE);
    }

    /** Where the tiles are in a group: the place in the list of its files, or -1 */
    private int place(int group) {
        if (index.fileNameTables == null || index.fileNameTables[group] == null) {
            return -1;
        }
        int file = index.fileNameTables[group].find(StringTools.intHashCp1252("area"));
        int[] files = cache.table(ARCHIVE).getGroups().get(group).getFiles();
        for (int i = 0; file >= 0 && i < files.length; i++) {
            if (files[i] == file) {
                return i;
            }
        }
        return -1;
    }

    private List<byte[]> files(int group) {
        return new ArrayList<>(Settings.Companion.split(js5.decodeContainer(cache.raw(ARCHIVE, group)), cache.table(ARCHIVE).getGroups().get(group).getFiles().length));
    }

    private byte[] area(int group) {
        int place = place(group);
        return place < 0 ? null : files(group).get(place);
    }

    @Override
    public byte[] fetchgroup(int group) {
        if (!cache.table(ARCHIVE).getGroups().containsKey(group)) {
            return null;
        }
        List<byte[]> files = files(group);
        int place = place(group);
        byte[] known = place < 0 ? null : AreaFile.INSTANCE.read(files.get(place), true);
        if (known != null) {
            files.set(place, known);
        }
        byte[] all = Settings.Companion.join(files);
        return ByteBuffer.allocate(all.length + 5).put((byte) 0).putInt(all.length).put(all).array();
    }

    @Override
    public void requestGroup(int group) {
    }

    @Override
    public int completePercentage(int group) {
        return 100;
    }

    @Override
    public Js5Index index() {
        return index;
    }
}
