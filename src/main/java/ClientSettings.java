import com.jagex.core.io.Packet;
import com.jagex.js5.Js5Archive;
import com.jagex.js5.Js5Index;
import com.jagex.js5.ResourceProvider;
import com.jagex.js5.js5;
import org.redrune.maps.Settings;
import org.redrune.osrs.Cache;
import org.redrune.osrs.ClientCache;

import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Gives the client the settings of objects or NPCs the way it knows them, from a cache that has longer numbers in them, see {@link Settings} */
final class ClientSettings extends ResourceProvider {

    /** So many groups are looked at to find out what a cache has */
    private static final int SOME = 24;

    private final Cache cache;
    private final int archive;
    private final More more;
    private final Js5Index index;

    private ClientSettings(Cache cache, int archive, More more) {
        this.cache = cache;
        this.archive = archive;
        this.more = more;
        byte[] raw = cache.raw(Js5Archive.ARCHIVESET, archive);
        this.index = new Js5Index(raw, Packet.getcrc(raw.length, raw), null);
    }

    /** @param models where the client takes models from. Those that two bytes are not enough for are added to it. */
    static js5 open(Cache cache, int archive, js5 models, More more) {
        ClientSettings settings = new ClientSettings(cache, archive, more);
        List<Integer> groups = new ArrayList<>(cache.table(archive).getGroups().keySet());
        List<List<byte[]>> some = new ArrayList<>();
        for (int i = 0; i < groups.size(); i += Math.max(1, groups.size() / SOME)) {
            some.add(settings.files(groups.get(i)));
        }
        if (!Settings.Companion.isLong(some, archive == Js5Archive.CONFIG_NPC)) {
            return ClientCache.open(cache, archive);
        }
        if (models.osrs == null) {
            models.osrs = new js5(more, false, 1);
        } else if (cache.hasIndex(Js5Archive.MODELS_OSRS)) {
            throw new IllegalStateException("The client can have one other list of models, and this cache would need two");
        }
        return new js5(settings, false, 1);
    }

    private List<byte[]> files(int group) {
        return Settings.Companion.split(js5.decodeContainer(cache.raw(archive, group)), cache.table(archive).getGroups().get(group).getFiles().length);
    }

    @Override
    public byte[] fetchgroup(int group) {
        if (!cache.table(archive).getGroups().containsKey(group)) {
            return null;
        }
        List<byte[]> files = new ArrayList<>();
        for (byte[] data : files(group)) {
            files.add(known(data));
        }
        byte[] all = Settings.Companion.join(files);
        return ByteBuffer.allocate(all.length + 5).put((byte) 0).putInt(all.length).put(all).array();
    }

    private byte[] known(byte[] data) {
        boolean people = archive == Js5Archive.CONFIG_NPC;
        Settings.Read read = Settings.Companion.read(data, people, true, model -> model);
        if (read.getModels().stream().allMatch(model -> model < js5.OSRS_MODELS - 1)) {
            return read.getBytes();
        }
        byte[] bytes = Settings.Companion.read(data, people, true, more::number).getBytes();
        return ByteBuffer.allocate(bytes.length + 1).put((byte) Settings.OTHER_MODELS).put(bytes).array();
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

    /**
     * A second list of models, for objects and NPCs that have one with a number that is too high. The client takes all models of such a one from there, so
     * each that it needs gets a number in this list.
     */
    static final class More extends ResourceProvider {

        private static final int ROOM = 65535;

        private final Cache cache;
        private final List<Integer> models = new ArrayList<>();
        private final Map<Integer, Integer> numbers = new HashMap<>();
        private Js5Index index;

        More(Cache cache) {
            this.cache = cache;
        }

        /** The client wants to know at once what there is: as many groups as there is room for, with one file in each */
        private static Js5Index room() {
            ByteBuffer table = ByteBuffer.allocate(9 + ROOM * 14).put((byte) 0).putInt(4 + ROOM * 14).put((byte) 5).put((byte) 0).putShort((short) ROOM);
            for (int i = 0; i < ROOM; i++) {
                table.putShort((short) (i == 0 ? 0 : 1));
            }
            table.position(table.position() + ROOM * 8);
            for (int i = 0; i < ROOM; i++) {
                table.putShort((short) 1);
            }
            return new Js5Index(table.array(), Packet.getcrc(table.capacity(), table.array()), null);
        }

        synchronized int number(int model) {
            return numbers.computeIfAbsent(model, it -> {
                models.add(it);
                return models.size() - 1;
            });
        }

        /** The number of a model in the cache, from the one that the client has */
        synchronized int model(int number) {
            return number < js5.OSRS_MODELS || number - js5.OSRS_MODELS >= models.size() ? number : models.get(number - js5.OSRS_MODELS);
        }

        @Override
        public synchronized byte[] fetchgroup(int group) {
            return group < models.size() ? cache.raw(Js5Archive.MODELS, models.get(group)) : null;
        }

        @Override
        public void requestGroup(int group) {
        }

        @Override
        public int completePercentage(int group) {
            return 100;
        }

        @Override
        public synchronized Js5Index index() {
            if (index == null) {
                index = room();
            }
            return index;
        }
    }
}
