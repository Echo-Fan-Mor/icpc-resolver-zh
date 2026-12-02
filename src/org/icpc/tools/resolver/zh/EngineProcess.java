package org.icpc.tools.resolver.zh;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.stream.Collectors;

enum EngineAction {
    CHECK("正在检查比赛数据…", "检查已完成。"),
    RESOLVE("正在载入比赛并生成滚榜步骤…", "滚榜窗口已关闭。"),
    MERGE("正在合并正式榜和打星榜…", "双榜已合并。"),
    AVATARS("正在准备牛客头像下载…", "头像下载已完成。"),
    AWARDS("正在运行奖项设置…", "奖项窗口已关闭。若另存了 Event Feed，请选择新文件。");

    private final String inProgress;
    private final String complete;

    EngineAction(String inProgress, String complete) {
        this.inProgress = inProgress;
        this.complete = complete;
    }

    String inProgress() { return inProgress; }
    String complete() { return complete; }
}

final class EngineProcess {
    enum ScoreboardStyle {
        BOARD("外榜（浅色）"), BOARD_DARK("外榜（深色）"), CLASSIC("经典");

        private final String label;

        ScoreboardStyle(String label) { this.label = label; }

        @Override
        public String toString() { return label; }
    }

    enum RankBand {
        MEDALS("奖牌分区"), SOLVED("过题数分区"), BOTH("奖牌＋过题数"), OFF("关闭");

        private final String label;

        RankBand(String label) { this.label = label; }

        @Override
        public String toString() { return label; }
    }

    enum AwardDisplay {
        CEREMONY("完整颁奖"), SCOREBOARD_ONLY("只滚榜");

        private final String label;

        AwardDisplay(String label) { this.label = label; }

        @Override
        public String toString() { return label; }
    }

    record Projection(int display, double speed, boolean singleStep, ScoreboardStyle style, RankBand rankBand,
            AwardDisplay awardDisplay) { }

    private final Path appDirectory;
    private Path log;

    EngineProcess(Path appDirectory) {
        this.appDirectory = appDirectory;
    }

    Process start(EngineAction action, Path source, String font, Projection projection, Path... extraPaths)
            throws IOException {
        Path data = Path.of(System.getProperty("resolver.zh.dataDir",
                Path.of(System.getProperty("user.home"), ".icpc-resolver-zh").toString()));
        Path directory = Files.createTempDirectory(Files.createDirectories(data.resolve("logs")), "run-");
        log = Files.createFile(directory.resolve("engine.log"));
        ProcessBuilder builder = new ProcessBuilder(command(action, source, projection, extraPaths));
        builder.directory(directory.toFile());
        builder.redirectErrorStream(true);
        if (font != null) {
            builder.environment().put("ICPC_FONT", font);
        }
        return builder.start();
    }

    Path log() { return log; }

    private List<String> command(EngineAction action, Path source, Projection projection, Path[] extraPaths)
            throws IOException {
        String platform = System.getProperty("os.name").toLowerCase(Locale.ROOT);
        boolean mac = platform.contains("mac");
        boolean windows = platform.startsWith("windows");
        Path java = Path.of(System.getProperty("java.home"), "bin", windows ? "java.exe" : "java");
        List<String> args = new ArrayList<>(List.of(java.toString(), "-Xmx4096m", "-Dfile.encoding=UTF-8",
                "-Duser.language=zh", "-Duser.country=CN"));
        // The launcher reads the child streams as UTF-8. Windows can choose a different console
        // charset from file.encoding, and JDK 17 uses the older names for these properties.
        String streamEncoding = Runtime.version().feature() < 19 ? "sun." : "";
        args.add("-D" + streamEncoding + "stdout.encoding=UTF-8");
        args.add("-D" + streamEncoding + "stderr.encoding=UTF-8");
        Path lib = appDirectory.resolve("lib");
        List<Path> jars;
        try (var files = Files.list(lib)) {
            jars = new ArrayList<>(files.filter(file -> file.getFileName().toString().endsWith(".jar"))
                    .filter(file -> !file.getFileName().toString().startsWith("swt-")).sorted().toList());
        }
        if (action == EngineAction.AWARDS) {
            if (mac) {
                args.add("-XstartOnFirstThread");
            }
            Path swt = lib.resolve(swtJar(mac, windows));
            if (!Files.isRegularFile(swt)) {
                throw new IOException("找不到当前平台的奖项窗口依赖。");
            }
            jars.add(swt);
            if (source != null) {
                args.add("-Dresolver.zh.source=" + source);
            }
        } else if (action == EngineAction.CHECK || action == EngineAction.AVATARS || action == EngineAction.MERGE) {
            args.add("-Djava.awt.headless=true");
        } else {
            args.add("-Dresolver.zh.launcher=true");
            args.add("-Dresolver.zh.scoreboard=" + projection.style().name());
            args.add("-Dresolver.zh.rankBand=" + projection.rankBand().name());
        }
        jars.add(appDirectory.resolve("launcher.jar"));
        args.add("-cp");
        args.add(jars.stream().map(Path::toString).collect(Collectors.joining(File.pathSeparator)));
        switch (action) {
            case AWARDS -> args.add("org.icpc.tools.resolver.awards.Awards");
            case CHECK -> {
                args.add(EngineCheck.class.getName());
                args.add(source.toString());
            }
            case AVATARS, MERGE -> {
                args.add((action == EngineAction.MERGE ? DualBoardMerge.class : NowcoderAvatars.class).getName());
                args.add(source.toString());
                for (Path path : extraPaths) {
                    args.add(path.toString());
                }
            }
            case RESOLVE -> {
                args.addAll(List.of("org.icpc.tools.resolver.Resolver", source.toString(), "--display",
                        Integer.toString(projection.display()), "--speed", Double.toString(projection.speed())));
                if (projection.singleStep()) {
                    args.add("--singleStep");
                }
                if (projection.awardDisplay() == AwardDisplay.SCOREBOARD_ONLY) {
                    args.add("--scoreboardOnly");
                }
            }
        }
        return args;
    }

    private static String swtJar(boolean mac, boolean windows) {
        String arch = System.getProperty("os.arch");
        if (mac && (arch.equals("aarch64") || arch.equals("arm64"))) {
            return "swt-cocoa-macosx-aarch64.jar";
        }
        if (!arch.equals("amd64") && !arch.equals("x86_64")) {
            throw new IllegalArgumentException("官方奖项窗口暂不支持当前处理器。");
        }
        if (mac) {
            return "swt-cocoa-macosx-x86_64.jar";
        }
        return windows ? "swt-win32-win32-x86_64.jar" : "swt-gtk-linux-x86_64.jar";
    }
}
