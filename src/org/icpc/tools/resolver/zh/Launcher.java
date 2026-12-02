package org.icpc.tools.resolver.zh;

import java.awt.BorderLayout;
import java.awt.Color;
import java.awt.Desktop;
import java.awt.Dimension;
import java.awt.FlowLayout;
import java.awt.Font;
import java.awt.FontFormatException;
import java.awt.Graphics;
import java.awt.GraphicsDevice;
import java.awt.GraphicsEnvironment;
import java.awt.GridBagConstraints;
import java.awt.GridBagLayout;
import java.awt.Insets;
import java.awt.event.WindowAdapter;
import java.awt.event.WindowEvent;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.text.ParseException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutionException;

import javax.swing.BorderFactory;
import javax.swing.Box;
import javax.swing.BoxLayout;
import javax.swing.JButton;
import javax.swing.JCheckBox;
import javax.swing.JComboBox;
import javax.swing.JComponent;
import javax.swing.JFileChooser;
import javax.swing.JFrame;
import javax.swing.JLabel;
import javax.swing.JOptionPane;
import javax.swing.JPanel;
import javax.swing.JSpinner;
import javax.swing.JTextArea;
import javax.swing.JTextField;
import javax.swing.SpinnerNumberModel;
import javax.swing.SwingUtilities;
import javax.swing.SwingWorker;
import javax.swing.UIManager;
import javax.swing.filechooser.FileNameExtensionFilter;
import javax.swing.plaf.FontUIResource;

import org.icpc.tools.resolver.zh.EngineProcess.AwardDisplay;
import org.icpc.tools.resolver.zh.EngineProcess.Projection;
import org.icpc.tools.resolver.zh.EngineProcess.RankBand;
import org.icpc.tools.resolver.zh.EngineProcess.ScoreboardStyle;

public final class Launcher {
    private static final Color BACKGROUND = new Color(0xeef3f7);
    private static final Color INK = new Color(0x152b38);
    private static final Color SECONDARY = new Color(0x46606c);
    private static final Color EDGE = new Color(0xd7e1e8);
    private static final Color ACCENT = new Color(0x006a62);
    private static final Color ERROR = new Color(0xa12028);
    private static final String GLYPHS = "滚榜名次队伍解题罚时奖项程序设计";
    private static final String BUNDLED_FONT_LABEL = "Noto Sans CJK SC（内置）";
    private static final List<String> PREFERRED_FONTS = List.of("PingFang SC", "Microsoft YaHei",
            "DengXian", "Noto Sans CJK SC", "Source Han Sans SC", "WenQuanYi Zen Hei", Font.SANS_SERIF);

    private final JFrame frame = new JFrame("ICPC 滚榜");
    private final JTextField source = new JTextField(27);
    private final JComboBox<Screen> screens = new JComboBox<>();
    private final JComboBox<String> fonts = new JComboBox<>();
    private final JComboBox<ScoreboardStyle> scoreboardStyle = new JComboBox<>(ScoreboardStyle.values());
    private final JComboBox<RankBand> rankBand = new JComboBox<>(RankBand.values());
    private final JComboBox<AwardDisplay> awardDisplay = new JComboBox<>(AwardDisplay.values());
    private final JSpinner speed = new JSpinner(new SpinnerNumberModel(1.0, 0.25, 4.0, 0.25));
    private final JCheckBox singleStep = new JCheckBox("每次揭晓后停顿", true);
    private final JTextArea status = new JTextArea(2, 36);
    private final JButton choose = new JButton("选择…");
    private final JButton demo = new JButton("载入示例");
    private final JButton merge = new JButton("合并双榜…");
    private final JButton check = new JButton("检查数据");
    private final JButton avatars = new JButton("牛客头像");
    private final JButton awards = new JButton("设置奖项");
    private final JButton start = new JButton("开始滚榜") {
        @Override
        protected void paintComponent(Graphics graphics) {
            Color fill = getModel().isArmed() ? ACCENT.darker() : ACCENT;
            graphics.setColor(isEnabled() ? fill : EDGE);
            graphics.fillRect(0, 0, getWidth(), getHeight());
            super.paintComponent(graphics);
        }
    };
    private final JButton refresh = new JButton("刷新屏幕");
    private final JButton logButton = new JButton("打开日志");
    private final Path appDirectory;
    private final Path bundledFont;
    private Process running;
    private boolean downloadingAvatars;
    private boolean avatarStopRequested;
    private Path lastLog;

    private Launcher(Path appDirectory, Path bundledFont) {
        this.appDirectory = appDirectory;
        this.bundledFont = bundledFont;
        source.getAccessibleContext().setAccessibleName("比赛数据路径");
        source.setToolTipText("可输入 Event Feed 文件或比赛包目录的路径");
        rankBand.setToolTipText("奖牌底纹在名次列，过题数底纹在队名列。可同时显示。");
        awardDisplay.setToolTipText("只滚榜会直接显示榜单，跳过颁奖页和队伍照片。");
        speed.setEditor(new JSpinner.NumberEditor(speed, "0.00"));
        singleStep.setOpaque(false);

        GraphicsEnvironment graphics = GraphicsEnvironment.getLocalGraphicsEnvironment();
        if (bundledFont != null) {
            fonts.addItem(BUNDLED_FONT_LABEL);
        }
        Arrays.stream(graphics.getAvailableFontFamilyNames(Locale.ENGLISH))
                .filter(name -> new Font(name, Font.PLAIN, 14).canDisplayUpTo(GLYPHS) == -1)
                .forEach(fonts::addItem);
        if (fonts.getItemCount() == 0) {
            fonts.addItem(Font.SANS_SERIF);
        }
        fonts.setSelectedItem(bundledFont == null ? defaultFont() : BUNDLED_FONT_LABEL);
        if (fonts.getSelectedItem() == null) {
            fonts.setSelectedIndex(0);
        }
        refreshScreens();

        choose.addActionListener(event -> chooseSource());
        demo.addActionListener(event -> loadDemo());
        merge.addActionListener(event -> mergeBoards());
        refresh.addActionListener(event -> refreshScreens());
        check.addActionListener(event -> launch(EngineAction.CHECK));
        avatars.addActionListener(event -> downloadAvatars());
        awards.addActionListener(event -> launch(EngineAction.AWARDS));
        start.addActionListener(event -> launch(EngineAction.RESOLVE));
        logButton.addActionListener(event -> openLog());
        logButton.setEnabled(false);
        setStatus("请选择已经判题结束的比赛数据，或载入示例进行演练。", false);

        frame.setDefaultCloseOperation(JFrame.DO_NOTHING_ON_CLOSE);
        frame.addWindowListener(new WindowAdapter() {
            @Override
            public void windowClosing(WindowEvent event) {
                if (running != null && running.isAlive()) {
                    setStatus(downloadingAvatars ? "请先停止头像下载，然后退出启动器。"
                            : "请先关闭正在运行的滚榜或奖项窗口，然后退出启动器。", true);
                    return;
                }
                frame.dispose();
            }
        });
        frame.setContentPane(content());
        frame.getRootPane().setDefaultButton(start);
        frame.pack();
        frame.setMinimumSize(new Dimension(700, frame.getHeight()));
        frame.setLocationRelativeTo(null);
    }

    public static void main(String[] args) throws Exception {
        if (GraphicsEnvironment.isHeadless()) {
            System.err.println("请在带有图形桌面的环境中启动 ICPC 滚榜。");
            System.exit(1);
        }
        Locale.setDefault(Locale.SIMPLIFIED_CHINESE);
        Path appDirectory = Path.of(Launcher.class.getProtectionDomain().getCodeSource().getLocation().toURI())
                .getParent();
        Path fontFile = appDirectory.resolve("fonts/NotoSansCJKsc-Regular.otf");
        Font bundled = loadFont(fontFile);
        Font uiFont = bundled == null ? new Font(defaultFont(), Font.PLAIN, 14) : bundled;
        for (Object key : UIManager.getDefaults().keySet().toArray()) {
            if (UIManager.get(key) instanceof FontUIResource font) {
                UIManager.put(key, new FontUIResource(uiFont.deriveFont(font.getStyle(),
                        (float) Math.max(13, font.getSize()))));
            }
        }
        UIManager.put("Button.gradient", null);
        SwingUtilities.invokeLater(() -> {
            Launcher launcher = new Launcher(appDirectory, bundled == null ? null : fontFile);
            if (args.length == 1) {
                launcher.source.setText(args[0]);
            }
            launcher.frame.setVisible(true);
        });
    }

    private static Font loadFont(Path file) {
        if (!Files.isRegularFile(file)) {
            return null;
        }
        try {
            return Font.createFont(Font.TRUETYPE_FONT, file.toFile());
        } catch (IOException | FontFormatException exception) {
            System.err.println("无法读取内置中文字体：" + exception.getMessage());
            return null;
        }
    }

    private static String defaultFont() {
        return PREFERRED_FONTS.stream()
                .filter(name -> {
                    Font font = new Font(name, Font.PLAIN, 14);
                    return font.getFamily(Locale.ENGLISH).equalsIgnoreCase(name) && font.canDisplayUpTo(GLYPHS) == -1;
                })
                .findFirst().orElse(Font.SANS_SERIF);
    }

    private JPanel content() {
        JPanel root = new JPanel(new BorderLayout());
        root.setBackground(BACKGROUND);
        JPanel header = new JPanel(new BorderLayout());
        header.setBackground(INK);
        header.setBorder(BorderFactory.createEmptyBorder(22, 26, 22, 26));
        JLabel title = label("ICPC 滚榜", 29, Font.BOLD, Color.WHITE);
        header.add(title, BorderLayout.WEST);
        header.add(label("Resolver v2.7.1470", 13, Font.PLAIN, new Color(0xb7ced7)), BorderLayout.EAST);
        root.add(header, BorderLayout.NORTH);

        JPanel body = new JPanel();
        body.setOpaque(false);
        body.setLayout(new BoxLayout(body, BoxLayout.Y_AXIS));
        body.setBorder(BorderFactory.createEmptyBorder(18, 22, 12, 22));

        JPanel importCard = card("比赛数据");
        JPanel importRow = new JPanel(new BorderLayout(8, 0));
        importRow.setOpaque(false);
        importRow.add(source, BorderLayout.CENTER);
        importRow.add(actions(choose, demo, merge), BorderLayout.EAST);
        importCard.add(importRow, BorderLayout.CENTER);
        importCard.add(label("Event Feed 文件（NDJSON、JSON、XML）或已解压的比赛包目录", 13, Font.PLAIN,
                SECONDARY), BorderLayout.SOUTH);
        body.add(importCard);
        body.add(Box.createVerticalStrut(12));

        JPanel displayCard = card("投屏设置");
        JPanel fields = new JPanel(new GridBagLayout());
        fields.setOpaque(false);
        row(fields, 0, "显示屏", screens, refresh);
        row(fields, 1, "中文字体", fonts, null);
        row(fields, 2, "播放速度", speed, label("倍率", 13, Font.PLAIN, SECONDARY));
        row(fields, 3, "推进方式", singleStep, null);
        row(fields, 4, "投屏风格", scoreboardStyle, null);
        row(fields, 5, "榜单底纹", rankBand, null);
        row(fields, 6, "颁奖展示", awardDisplay, null);
        displayCard.add(fields, BorderLayout.CENTER);
        body.add(displayCard);
        body.add(Box.createVerticalStrut(10));

        status.setEditable(false);
        status.setLineWrap(true);
        status.setWrapStyleWord(false);
        status.setOpaque(false);
        status.setFont(title.getFont().deriveFont(Font.PLAIN, 14f));
        status.getAccessibleContext().setAccessibleName("运行状态");
        status.setBorder(BorderFactory.createEmptyBorder(3, 3, 0, 3));
        status.setAlignmentX(JComponent.LEFT_ALIGNMENT);
        body.add(status);
        root.add(body, BorderLayout.CENTER);

        JPanel footer = new JPanel(new BorderLayout(8, 0));
        footer.setBackground(Color.WHITE);
        footer.setBorder(BorderFactory.createCompoundBorder(BorderFactory.createMatteBorder(1, 0, 0, 0, EDGE),
                BorderFactory.createEmptyBorder(12, 22, 12, 22)));
        footer.add(logButton, BorderLayout.WEST);
        start.setContentAreaFilled(false);
        start.setOpaque(false);
        start.setForeground(Color.WHITE);
        start.setFont(start.getFont().deriveFont(Font.BOLD));
        start.setBorder(BorderFactory.createCompoundBorder(BorderFactory.createLineBorder(ACCENT),
                BorderFactory.createEmptyBorder(6, 18, 6, 18)));
        footer.add(actions(check, avatars, awards, start), BorderLayout.EAST);
        root.add(footer, BorderLayout.SOUTH);
        return root;
    }

    private static JPanel card(String title) {
        JPanel panel = new JPanel(new BorderLayout(8, 8));
        panel.setAlignmentX(JComponent.LEFT_ALIGNMENT);
        panel.setBackground(Color.WHITE);
        panel.setBorder(BorderFactory.createCompoundBorder(BorderFactory.createLineBorder(EDGE),
                BorderFactory.createEmptyBorder(13, 15, 13, 15)));
        panel.add(label(title, 16, Font.BOLD, INK), BorderLayout.NORTH);
        return panel;
    }

    private static JLabel label(String text, int size, int style, Color color) {
        JLabel label = new JLabel(text);
        label.setFont(label.getFont().deriveFont(style, (float) size));
        label.setForeground(color);
        return label;
    }

    private static JPanel actions(JButton... buttons) {
        JPanel panel = new JPanel(new FlowLayout(FlowLayout.RIGHT, 6, 0));
        panel.setOpaque(false);
        for (JButton button : buttons) {
            panel.add(button);
        }
        return panel;
    }

    private static void row(JPanel panel, int number, String name, JComponent field, JComponent accessory) {
        JLabel caption = label(name, 13, Font.PLAIN, SECONDARY);
        caption.setLabelFor(field);
        GridBagConstraints cell = new GridBagConstraints();
        cell.gridy = number;
        cell.anchor = GridBagConstraints.LINE_START;
        cell.insets = new Insets(3, 0, 3, 12);
        panel.add(caption, cell);
        cell.gridx = 1;
        cell.fill = GridBagConstraints.HORIZONTAL;
        cell.weightx = 1;
        panel.add(field, cell);
        if (accessory != null) {
            cell.gridx = 2;
            cell.weightx = 0;
            cell.fill = GridBagConstraints.NONE;
            cell.insets = new Insets(3, 0, 3, 0);
            panel.add(accessory, cell);
        }
    }

    private void chooseSource() {
        JFileChooser chooser = new JFileChooser();
        chooser.setDialogTitle("选择比赛数据");
        chooser.setFileSelectionMode(JFileChooser.FILES_AND_DIRECTORIES);
        chooser.setFileFilter(new FileNameExtensionFilter("ICPC Event Feed", "ndjson", "json", "xml"));
        if (chooser.showDialog(frame, "选用此数据") == JFileChooser.APPROVE_OPTION) {
            source.setText(chooser.getSelectedFile().getAbsolutePath());
            setStatus("已选择比赛数据，可以检查或开始滚榜。", false);
        }
    }

    private void loadDemo() {
        Path demoPackage = appDirectory.resolve("samples/logo-demo");
        if (Files.isRegularFile(demoPackage.resolve("event-feed.ndjson"))) {
            source.setText(demoPackage.toString());
            setStatus("已载入校徽投屏演练赛。包含中文队名、学校校徽、封榜后提交和奖项。", false);
            return;
        }
        Path demoFile = appDirectory.resolve("samples/event-feed.ndjson");
        if (!Files.isRegularFile(demoFile)) {
            setStatus("找不到随包提供的示例数据。", true);
            return;
        }
        source.setText(demoFile.toString());
        setStatus("已载入示例。包含中文队名、封榜后提交和奖项。", false);
    }

    private void mergeBoards() {
        JFileChooser chooser = new JFileChooser();
        chooser.setFileFilter(new FileNameExtensionFilter("Event Feed（NDJSON）", "ndjson"));
        chooser.setAcceptAllFileFilterUsed(false);
        chooser.setDialogTitle("选择正式榜 NDJSON");
        if (chooser.showOpenDialog(frame) != JFileChooser.APPROVE_OPTION) {
            return;
        }
        Path official = chooser.getSelectedFile().toPath().toAbsolutePath().normalize();

        chooser.setSelectedFile(null);
        chooser.setDialogTitle("选择打星榜 NDJSON");
        if (chooser.showOpenDialog(frame) != JFileChooser.APPROVE_OPTION) {
            return;
        }
        Path stars = chooser.getSelectedFile().toPath().toAbsolutePath().normalize();

        chooser.setCurrentDirectory(official.getParent().toFile());
        String name = official.getFileName().toString().replaceFirst("(?i)\\.ndjson$", "");
        chooser.setSelectedFile(official.resolveSibling(name + "-双榜.ndjson").toFile());
        chooser.setDialogTitle("保存合并后的比赛数据");
        if (chooser.showSaveDialog(frame) != JFileChooser.APPROVE_OPTION) {
            return;
        }
        Path output = chooser.getSelectedFile().toPath().toAbsolutePath().normalize();
        if (!output.getFileName().toString().toLowerCase(Locale.ROOT).endsWith(".ndjson")) {
            output = output.resolveSibling(output.getFileName().toString() + ".ndjson");
        }

        try {
            EngineProcess engine = new EngineProcess(appDirectory);
            EngineAction action = EngineAction.MERGE;
            running = engine.start(action, official, null, null, stars, output);
            lastLog = engine.log();
            setBusy(true);
            setStatus(action.inProgress(), false);
            watch(action, running, lastLog, output);
        } catch (IllegalArgumentException | IOException exception) {
            setStatus("无法启动。" + exception.getMessage(), true);
        }
    }

    private void refreshScreens() {
        Screen selected = (Screen) screens.getSelectedItem();
        screens.removeAllItems();
        for (Screen screen : availableScreens()) {
            screens.addItem(screen);
            if (selected != null && selected.id().equals(screen.id())) {
                screens.setSelectedItem(screen);
            }
        }
        if (selected == null) {
            String id = GraphicsEnvironment.getLocalGraphicsEnvironment().getDefaultScreenDevice().getIDstring();
            availableScreens().stream().filter(screen -> screen.id().equals(id)).findFirst()
                    .ifPresent(screens::setSelectedItem);
        }
    }

    private static List<Screen> availableScreens() {
        GraphicsDevice[] devices = GraphicsEnvironment.getLocalGraphicsEnvironment().getScreenDevices();
        List<Screen> result = new ArrayList<>();
        for (int i = 0; i < devices.length; i++) {
            GraphicsDevice device = devices[i];
            var bounds = device.getDefaultConfiguration().getBounds();
            result.add(new Screen(i + 1, device.getIDstring(), bounds.width, bounds.height));
        }
        return result;
    }

    private void launch(EngineAction action) {
        try {
            Path input = selectedSource(action);
            Projection projection = null;
            if (action == EngineAction.RESOLVE) {
                speed.commitEdit();
                Screen display = (Screen) screens.getSelectedItem();
                if (display == null || !availableScreens().contains(display)) {
                    refreshScreens();
                    throw new IllegalArgumentException("显示屏已变化，请重新选择投屏屏幕。");
                }
                projection = new Projection(display.number(), ((Number) speed.getValue()).doubleValue(),
                        singleStep.isSelected(), (ScoreboardStyle) scoreboardStyle.getSelectedItem(),
                        (RankBand) rankBand.getSelectedItem(), (AwardDisplay) awardDisplay.getSelectedItem());
            }
            EngineProcess engine = new EngineProcess(appDirectory);
            String font = (String) fonts.getSelectedItem();
            if (BUNDLED_FONT_LABEL.equals(font)) {
                font = bundledFont.toString();
            }
            Process process = engine.start(action, input, font, projection);
            running = process;
            lastLog = engine.log();
            setBusy(true);
            setStatus(action.inProgress(), false);
            watch(action, process, lastLog, null);
        } catch (ParseException exception) {
            setStatus("请输入 0.25 至 4.00 之间的播放速度。", true);
        } catch (IllegalArgumentException | IOException exception) {
            setStatus("无法启动。" + exception.getMessage(), true);
        }
    }

    private void downloadAvatars() {
        if (downloadingAvatars) {
            avatarStopRequested = true;
            avatars.setEnabled(false);
            running.destroy();
            setStatus("正在停止头像下载…", false);
            return;
        }

        try {
            Path input = selectedSource(EngineAction.AVATARS);
            Object[] modes = {"个人赛 · 使用队伍 ID", "导入 UID 对照表", "取消"};
            int mode = JOptionPane.showOptionDialog(frame,
                    "请选择牛客 UID 的来源。个人赛模式适用于队伍 ID 就是牛客 UID 的导出文件。",
                    "获取牛客公开头像", JOptionPane.DEFAULT_OPTION, JOptionPane.QUESTION_MESSAGE, null, modes,
                    modes[1]);
            if (mode != 0 && mode != 1) {
                return;
            }

            Path mapping = null;
            if (mode == 1) {
                JFileChooser chooser = new JFileChooser();
                chooser.setDialogTitle("选择队伍 ID 与牛客 UID 的 TSV 对照表");
                chooser.setFileFilter(new FileNameExtensionFilter("TSV 对照表", "tsv"));
                if (chooser.showOpenDialog(frame) != JFileChooser.APPROVE_OPTION) {
                    return;
                }
                mapping = chooser.getSelectedFile().toPath().toAbsolutePath().normalize();
            }

            Path output = input;
            if (Files.isRegularFile(input)) {
                JFileChooser chooser = new JFileChooser(input.getParent().toFile());
                chooser.setDialogTitle("选择存放头像比赛包的上级目录");
                chooser.setFileSelectionMode(JFileChooser.DIRECTORIES_ONLY);
                chooser.setSelectedFile(input.getParent().toFile());
                if (chooser.showDialog(frame, "在此保存") != JFileChooser.APPROVE_OPTION) {
                    return;
                }
                String name = input.getFileName().toString().replaceFirst("\\.[^.]+$", "");
                output = chooser.getSelectedFile().toPath().toAbsolutePath().normalize().resolve(name + "-头像比赛包");
            }

            EngineAction action = EngineAction.AVATARS;
            EngineProcess engine = new EngineProcess(appDirectory);
            Path[] arguments = mapping == null ? new Path[] {output} : new Path[] {output, mapping};
            running = engine.start(action, input, null, null, arguments);
            lastLog = engine.log();
            downloadingAvatars = true;
            avatarStopRequested = false;
            setBusy(true);
            avatars.setText("停止下载");
            setStatus(action.inProgress(), false);
            watch(action, running, lastLog, output);
        } catch (IllegalArgumentException | IOException exception) {
            setStatus("无法启动头像下载。" + exception.getMessage(), true);
        }
    }

    private Path selectedSource(EngineAction action) {
        if (source.getText().isBlank()) {
            if (action == EngineAction.AWARDS) {
                return null;
            }
            throw new IllegalArgumentException("请选择比赛数据。");
        }
        Path input = Path.of(source.getText().strip()).toAbsolutePath().normalize();
        if (!Files.isReadable(input) || (!Files.isRegularFile(input) && !Files.isDirectory(input))) {
            throw new IllegalArgumentException("找不到所选文件或目录，或当前用户无法读取。");
        }
        if (Files.isRegularFile(input) && !input.getFileName().toString().toLowerCase(Locale.ROOT)
                .matches(".+\\.(ndjson|json|xml)")) {
            throw new IllegalArgumentException("请选择 NDJSON、JSON、XML 文件或比赛包目录。");
        }
        return input;
    }

    private void watch(EngineAction action, Process process, Path log, Path resultSource) {
        new SwingWorker<EngineResult, String>() {
            @Override
            protected EngineResult doInBackground() throws Exception {
                String message = null;
                // Keep raw official diagnostics out of the status bar, but retain them in the log.
                try (var reader = new BufferedReader(new InputStreamReader(process.getInputStream(),
                        StandardCharsets.UTF_8)); var writer = Files.newBufferedWriter(log, StandardCharsets.UTF_8)) {
                    String line;
                    while ((line = reader.readLine()) != null) {
                        writer.write(line);
                        writer.newLine();
                        writer.flush();
                        if (line.startsWith("ZH_RESULT\t")) {
                            message = line.substring("ZH_RESULT\t".length());
                        } else if (line.startsWith("ZH_PROGRESS\t")) {
                            publish(line.substring("ZH_PROGRESS\t".length()));
                        } else if (line.equals("ZH_RESOLVER_READY")) {
                            publish("滚榜窗口已打开。在投屏窗口用空格推进，B 回退，Ctrl+Q 退出。");
                        } else if (line.contains("unjudged submissions")) {
                            message = "数据仍有未判完的提交，请在判题结束后重新导出。";
                        } else if (line.contains("Contest is not over")) {
                            message = "比赛尚未完结，请在评测系统中完成比赛后重新导出。";
                        }
                    }
                } catch (IOException exception) {
                    process.destroy();
                    throw exception;
                }
                return new EngineResult(process.waitFor(), message);
            }

            @Override
            protected void process(List<String> updates) {
                if (action == EngineAction.AVATARS && avatarStopRequested) {
                    return;
                }
                setStatus(updates.get(updates.size() - 1), false);
            }

            @Override
            protected void done() {
                running = null;
                downloadingAvatars = false;
                avatars.setText("牛客头像");
                setBusy(false);
                if (action == EngineAction.AVATARS && avatarStopRequested) {
                    setStatus("已停止头像下载。再次运行可继续补齐头像。", false);
                    return;
                }
                try {
                    EngineResult result = get();
                    if (resultSource != null && result.exitCode() == 0) {
                        source.setText(resultSource.toString());
                    }
                    String message = result.message();
                    if (message == null) {
                        message = result.exitCode() == 0 ? action.complete()
                                : "操作未完成，可打开日志查看详情（退出码 " + result.exitCode() + "）。";
                    }
                    setStatus(message, result.exitCode() != 0);
                } catch (InterruptedException exception) {
                    Thread.currentThread().interrupt();
                    setStatus("操作被中断。", true);
                } catch (ExecutionException exception) {
                    setStatus("运行失败，请打开日志查看详情。" + exception.getCause().getMessage(), true);
                }
            }
        }.execute();
    }

    private void setBusy(boolean busy) {
        for (JComponent component : List.of(source, screens, fonts, speed, singleStep, scoreboardStyle, rankBand,
                awardDisplay, choose, demo, merge, refresh, check, awards, start)) {
            component.setEnabled(!busy);
        }
        avatars.setEnabled(!busy || downloadingAvatars);
        logButton.setEnabled(Files.isRegularFile(lastLog));
    }

    private void openLog() {
        if (lastLog == null) {
            return;
        }
        try {
            if (!Desktop.isDesktopSupported() || !Desktop.getDesktop().isSupported(Desktop.Action.OPEN)) {
                throw new IOException("打开文件的桌面服务不可用");
            }
            Desktop.getDesktop().open(lastLog.toFile());
        } catch (IOException exception) {
            JOptionPane.showMessageDialog(frame, lastLog.toString(), "日志路径", JOptionPane.INFORMATION_MESSAGE);
        }
    }

    private void setStatus(String text, boolean error) {
        status.setForeground(error ? ERROR : INK);
        status.setText(text);
    }

    private record Screen(int number, String id, int width, int height) {
        @Override
        public String toString() {
            return "屏幕 " + number + "  ·  " + width + " × " + height;
        }
    }

    private record EngineResult(int exitCode, String message) { }
}
