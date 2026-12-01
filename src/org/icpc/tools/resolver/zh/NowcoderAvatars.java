package org.icpc.tools.resolver.zh;

import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.StringReader;
import java.net.HttpURLConnection;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.FileAlreadyExistsException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

import javax.imageio.ImageIO;
import javax.swing.text.MutableAttributeSet;
import javax.swing.text.html.HTML;
import javax.swing.text.html.HTMLEditorKit;
import javax.swing.text.html.parser.ParserDelegator;

import org.icpc.tools.contest.Trace;
import org.icpc.tools.contest.model.feed.DiskContestSource;

public final class NowcoderAvatars {
    private static final String PROFILE_PREFIX = "https://ac.nowcoder.com/acm/contest/profile/";
    private static final Set<String> IMAGE_HOSTS = Set.of("images.nowcoder.com", "uploadfiles.nowcoder.com",
            "static.nowcoder.com");
    private static final Pattern UID = Pattern.compile("[1-9][0-9]{0,18}");
    private static final Pattern TEAM_ID = Pattern.compile("[A-Za-z0-9_-]{1,128}");
    private static final Pattern WINDOWS_DEVICE = Pattern.compile("(?i)CON|PRN|AUX|NUL|COM[0-9]|LPT[0-9]");
    private static final Pattern PROFILE_INFO = Pattern.compile("(?s)window\\.pageInfo\\s*=\\s*\\{(.*?)\\};");
    private static final Pattern PROFILE_UID = Pattern.compile("\\buid\\s*:\\s*['\"]([0-9]+)['\"]");
    private static final Pattern PERSONAL_PROFILE = Pattern.compile("\\bisTeam\\s*:\\s*false\\b");
    private static final Pattern PHOTO = Pattern.compile("(?i)photo(?:[._-].*)?\\.(?:png|jpe?g|svg)");
    private static final int MAX_PROFILE_BYTES = 2 * 1024 * 1024;
    private static final int MAX_IMAGE_BYTES = 8 * 1024 * 1024;
    private static final int MAX_IMAGE_DIMENSION = 4096;
    private long nextRequest;

    public static void main(String[] args) {
        Trace.init("Nowcoder avatar downloader", "nowcoder-avatars", args);
        if (args.length != 2 && args.length != 3) {
            result("头像下载需要比赛数据、输出目录和可选的 TSV 对照表。");
            System.exit(1);
        }
        try {
            Path input = Path.of(args[0]);
            Path output = Path.of(args[1]);
            Path mapping = args.length == 3 ? Path.of(args[2]) : null;
            int code = new NowcoderAvatars().download(input, output, mapping);
            System.exit(code);
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            result("头像下载已中断。");
        } catch (IOException | IllegalArgumentException exception) {
            result("头像下载失败。" + exception.getMessage());
        } catch (Exception exception) {
            exception.printStackTrace(System.err);
            result("无法读取比赛数据。详情见日志。");
        }
        System.exit(1);
    }

    private int download(Path input, Path output, Path mapping) throws Exception {
        var teams = new LinkedHashMap<String, String>();
        var source = new DiskContestSource(input.toFile());
        try {
            var contest = source.loadContest(null);
            if (!source.waitForContest(10_000) || contest.getNumTeams() == 0) {
                throw new IOException("所选比赛数据中没有可读取的队伍。");
            }
            for (var team : contest.getTeams()) {
                teams.put(team.getId(), null);
            }
        } finally {
            source.close();
        }

        int teamCount = teams.size();
        if (mapping == null) {
            teams.replaceAll((team, unused) -> UID.matcher(team).matches() ? team : null);
        } else {
            readMapping(mapping, teams);
        }
        teams.values().removeIf(uid -> uid == null);
        if (teams.isEmpty()) {
            throw new IOException("比赛数据中没有可匹配的牛客用户 ID。团队赛请选用 TSV 对照表。");
        }
        for (String team : teams.keySet()) {
            if (!TEAM_ID.matcher(team).matches() || WINDOWS_DEVICE.matcher(team).matches()) {
                throw new IOException("队伍 ID 无法用作比赛包目录：" + team);
            }
        }

        Path packageRoot = preparePackage(input, output);
        Path teamsDirectory = safeDirectory(packageRoot, "teams");
        int saved = 0;
        int skipped = teamCount - teams.size();
        int failed = 0;
        int processed = 0;
        Map<String, BufferedImage> sharedAvatars = new HashMap<>();
        Map<String, Integer> uidUses = new HashMap<>();
        for (String uid : teams.values()) {
            uidUses.merge(uid, 1, Integer::sum);
        }
        for (var entry : teams.entrySet()) {
            String team = entry.getKey();
            String uid = entry.getValue();
            System.out.printf("ZH_PROGRESS\t正在获取牛客头像 %d/%d…%n", ++processed, teams.size());
            try {
                Path teamDirectory = safeDirectory(teamsDirectory, team);
                if (hasPhoto(teamDirectory)) {
                    skipped++;
                    continue;
                }
                BufferedImage image = sharedAvatars.get(uid);
                if (image == null) {
                    image = fetchAvatar(uid);
                    if (uidUses.get(uid) > 1) {
                        sharedAvatars.put(uid, image);
                    }
                }
                writePhoto(teamDirectory.resolve("photo.png"), image);
                saved++;
            } catch (RequestBlocked exception) {
                failed += teams.size() - processed + 1;
                System.err.println(exception.getMessage());
                break;
            } catch (FileAlreadyExistsException exception) {
                skipped++;
            } catch (IOException | IllegalArgumentException exception) {
                failed++;
                System.err.printf("队伍 %s、UID %s：%s%n", team, uid, exception.getMessage());
            }
        }

        result(String.format("已保存 %d 张头像，跳过 %d 支队伍，未获取 %d 张。%s", saved, skipped, failed,
                failed > 0 ? "详情见日志。" : "照片将在支持照片的颁奖页显示。"));
        return saved == 0 && failed > 0 ? 1 : 0;
    }

    private static void readMapping(Path mapping, Map<String, String> teams) throws IOException {
        try (var reader = Files.newBufferedReader(mapping, StandardCharsets.UTF_8)) {
            String line;
            int lineNumber = 0;
            while ((line = reader.readLine()) != null) {
                lineNumber++;
                if (lineNumber == 1 && line.startsWith("\uFEFF")) {
                    line = line.substring(1);
                }
                line = line.strip();
                if (line.isEmpty() || line.equals("team_id\tnowcoder_uid")) {
                    continue;
                }
                String[] fields = line.split("\\t", -1);
                if (fields.length != 2 || !UID.matcher(fields[1].strip()).matches()) {
                    throw new IOException("对照表第 " + lineNumber + " 行应包含队伍 ID 和数字牛客 UID。");
                }
                String teamId = fields[0].strip();
                if (!teams.containsKey(teamId) || teams.get(teamId) != null) {
                    throw new IOException("对照表第 " + lineNumber + " 行的队伍 ID 不存在或重复：" + teamId);
                }
                teams.put(teamId, fields[1].strip());
            }
        }
    }

    private static Path preparePackage(Path input, Path output) throws IOException {
        if (Files.isDirectory(input)) {
            if (!Files.isSameFile(input, output)) {
                throw new IOException("比赛包目录与输出目录不一致。");
            }
            return input.toRealPath();
        }
        if (Files.isSymbolicLink(output)) {
            throw new IOException("请选择实际的输出目录。");
        }
        Path root = Files.createDirectories(output).toRealPath();
        String filename = input.getFileName().toString().toLowerCase(Locale.ROOT);
        String feedName = filename.endsWith(".xml") ? "events.xml"
                : (filename.endsWith(".json") ? "event-feed.json" : "event-feed.ndjson");
        for (String name : Set.of("event-feed.ndjson", "event-feed.json", "events.xml")) {
            Path existing = root.resolve(name);
            if (Files.exists(existing, LinkOption.NOFOLLOW_LINKS)
                    && (!name.equals(feedName) || Files.isSymbolicLink(existing)
                            || !Files.isRegularFile(existing) || Files.mismatch(input, existing) != -1)) {
                throw new IOException("输出目录已有另一份比赛数据，请选择其他位置。");
            }
        }
        Path feed = root.resolve(feedName);
        if (!Files.isRegularFile(feed)) {
            Path staging = Files.createTempFile(root, ".event-feed-", ".tmp");
            try {
                Files.copy(input, staging, StandardCopyOption.REPLACE_EXISTING);
                Files.move(staging, feed);
            } finally {
                Files.deleteIfExists(staging);
            }
        }
        return root;
    }

    private static Path safeDirectory(Path parent, String name) throws IOException {
        Path entry = parent.resolve(name);
        if (!Files.exists(entry, LinkOption.NOFOLLOW_LINKS)) {
            Files.createDirectory(entry);
        }
        if (Files.isSymbolicLink(entry) || !Files.isDirectory(entry) || !entry.toRealPath().startsWith(parent)) {
            throw new IOException("无法安全使用照片目录：" + name);
        }
        return entry;
    }

    private static boolean hasPhoto(Path directory) throws IOException {
        try (var files = Files.list(directory)) {
            return files.anyMatch(file -> PHOTO.matcher(file.getFileName().toString()).matches());
        }
    }

    private BufferedImage fetchAvatar(String uid) throws IOException, InterruptedException {
        URI profile = URI.create(PROFILE_PREFIX + uid);
        String html = new String(fetch(profile, MAX_PROFILE_BYTES, false), StandardCharsets.UTF_8);
        URI photo = profilePhoto(html, uid);
        byte[] image = fetch(photo, MAX_IMAGE_BYTES, true);
        return readImage(image);
    }

    static URI profilePhoto(String html, String uid) throws IOException {
        var pageInfo = PROFILE_INFO.matcher(html);
        if (!pageInfo.find() || !PERSONAL_PROFILE.matcher(pageInfo.group(1)).find()) {
            throw new IOException("牛客个人主页不可公开访问，或该 ID 属于队伍。");
        }
        var profileUid = PROFILE_UID.matcher(pageInfo.group(1));
        if (!profileUid.find() || !profileUid.group(1).equals(uid)) {
            throw new IOException("牛客主页的用户 ID 与输入的 UID 不一致。");
        }
        var avatar = new ProfileAvatar();
        new ParserDelegator().parse(new StringReader(html), avatar, true);
        if (avatar.source == null) {
            throw new IOException("牛客主页没有公开头像。");
        }
        String url = avatar.source.strip();
        if (url.startsWith("//")) {
            url = "https:" + url;
        } else if (url.startsWith("http://")) {
            url = "https://" + url.substring("http://".length());
        }
        return checkedImageUri(URI.create(url));
    }

    private static URI checkedImageUri(URI uri) throws IOException {
        if (!"https".equalsIgnoreCase(uri.getScheme()) || uri.getUserInfo() != null || uri.getHost() == null
                || !IMAGE_HOSTS.contains(uri.getHost().toLowerCase(Locale.ROOT))
                || (uri.getPort() != -1 && uri.getPort() != 443)) {
            throw new IOException("头像链接不在支持的牛客图片域名上。");
        }
        return uri;
    }

    private byte[] fetch(URI uri, int limit, boolean image) throws IOException, InterruptedException {
        for (int redirects = 0; redirects <= 2; redirects++) {
            long waitNanos = nextRequest - System.nanoTime();
            if (waitNanos > 0) {
                TimeUnit.NANOSECONDS.sleep(waitNanos);
            }
            nextRequest = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(450);
            HttpURLConnection connection = (HttpURLConnection) uri.toURL().openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(8_000);
            connection.setReadTimeout(10_000);
            connection.setRequestProperty("User-Agent", "ICPC Resolver desktop (public Nowcoder avatars)");
            try {
                int status = connection.getResponseCode();
                if (status == 403 || status == 429) {
                    throw new RequestBlocked("牛客拒绝访问或限制请求（HTTP " + status + "），已停止批量下载。");
                }
                if (image && (status == 301 || status == 302 || status == 307 || status == 308)) {
                    String location = connection.getHeaderField("Location");
                    if (location != null) {
                        uri = checkedImageUri(uri.resolve(location));
                        continue;
                    }
                }
                if (status != 200) {
                    throw new IOException("牛客公开资源返回 HTTP " + status + "。");
                }
                try (InputStream body = connection.getInputStream()) {
                    byte[] bytes = body.readNBytes(limit + 1);
                    if (bytes.length > limit) {
                        throw new IOException("牛客返回的文件超出下载大小限制。");
                    }
                    return bytes;
                }
            } finally {
                connection.disconnect();
            }
        }
        throw new IOException("头像链接重定向次数过多。");
    }

    private static BufferedImage readImage(byte[] bytes) throws IOException {
        try (var input = ImageIO.createImageInputStream(new ByteArrayInputStream(bytes))) {
            var readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) {
                throw new IOException("牛客返回了无法读取的头像格式。");
            }
            var reader = readers.next();
            try {
                reader.setInput(input, true, true);
                int width = reader.getWidth(0);
                int height = reader.getHeight(0);
                if (width < 1 || height < 1 || Math.max(width, height) > MAX_IMAGE_DIMENSION) {
                    throw new IOException("头像尺寸不受支持。");
                }
                BufferedImage original = reader.read(0);
                double scale = Math.min(1, 512.0 / Math.max(width, height));
                BufferedImage scaled = new BufferedImage(Math.max(1, (int) Math.round(width * scale)),
                        Math.max(1, (int) Math.round(height * scale)), BufferedImage.TYPE_INT_ARGB);
                Graphics2D graphics = scaled.createGraphics();
                try {
                    graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION,
                            RenderingHints.VALUE_INTERPOLATION_BILINEAR);
                    graphics.drawImage(original, 0, 0, scaled.getWidth(), scaled.getHeight(), null);
                } finally {
                    graphics.dispose();
                }
                return scaled;
            } finally {
                reader.dispose();
            }
        }
    }

    private static void writePhoto(Path photo, BufferedImage image) throws IOException {
        Path staging = Files.createTempFile(photo.getParent(), ".avatar-", ".tmp");
        try {
            if (!ImageIO.write(image, "png", staging.toFile())) {
                throw new IOException("无法编码 PNG 头像。");
            }
            Files.move(staging, photo);
        } finally {
            Files.deleteIfExists(staging);
        }
    }

    private static void result(String message) {
        System.out.println("ZH_RESULT\t" + message);
    }

    private static final class ProfileAvatar extends HTMLEditorKit.ParserCallback {
        private boolean inAvatar;
        private String source;

        @Override
        public void handleStartTag(HTML.Tag tag, MutableAttributeSet attributes, int position) {
            if (tag == HTML.Tag.A) {
                Object css = attributes.getAttribute(HTML.Attribute.CLASS);
                inAvatar = css != null && java.util.Arrays.asList(css.toString().split("\\s+")).contains("head-pic");
            }
        }

        @Override
        public void handleEndTag(HTML.Tag tag, int position) {
            if (tag == HTML.Tag.A) {
                inAvatar = false;
            }
        }

        @Override
        public void handleSimpleTag(HTML.Tag tag, MutableAttributeSet attributes, int position) {
            if (inAvatar && tag == HTML.Tag.IMG && source == null) {
                source = (String) attributes.getAttribute(HTML.Attribute.SRC);
            }
        }
    }

    private static final class RequestBlocked extends IOException {
        RequestBlocked(String message) {
            super(message);
        }
    }
}
