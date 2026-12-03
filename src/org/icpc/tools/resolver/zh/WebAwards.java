package org.icpc.tools.resolver.zh;

import java.io.File;
import java.io.IOException;
import java.io.PrintWriter;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.icpc.tools.contest.model.IAward;
import org.icpc.tools.contest.model.IAward.DisplayMode;
import org.icpc.tools.contest.model.ITeam;
import org.icpc.tools.contest.model.feed.DiskContestSource;
import org.icpc.tools.contest.model.feed.JSONArrayWriter;
import org.icpc.tools.contest.model.feed.JSONEncoder;
import org.icpc.tools.contest.model.feed.JSONParser;
import org.icpc.tools.contest.model.feed.JSONParser.JsonObject;
import org.icpc.tools.contest.model.feed.NDJSONFeedWriter;
import org.icpc.tools.contest.model.internal.Award;
import org.icpc.tools.contest.model.internal.Contest;
import org.icpc.tools.contest.model.util.AwardUtil;

final class WebAwards {
    private WebAwards() { }

    static void load(Contest contest, boolean hasPackageAwards, File overrides) throws IOException {
        if (overrides != null) {
            edit(contest, new JSONParser(overrides).readObject());
        } else if (!hasPackageAwards && contest.getAwards().length == 0) {
            AwardUtil.createDefaultAwards(contest);
        }
        AwardUtil.excludeUnofficialRecipients(contest);
    }

    private static void edit(Contest contest, JsonObject changes) throws IOException {
        if (changes == null) {
            throw new IOException("缺少奖项配置。");
        }
        if (changes.containsKey("awards")) {
            replace(contest, changes.getArray("awards"));
        }
        if (!changes.containsKey("rules")) {
            return;
        }
        JsonObject rules = changes.getJsonObject("rules");
        ITeam[] eligible = AwardUtil.eligibleTeams(contest);
        if (rules.containsKey("gold") || rules.containsKey("silver") || rules.containsKey("bronze")) {
            int gold = count(rules, "gold", eligible.length);
            int silver = count(rules, "silver", eligible.length);
            int bronze = count(rules, "bronze", eligible.length);
            if ((long) gold + silver + bronze > eligible.length) {
                throw new IOException("金、银、铜牌席位总数超过有资格的队伍数。");
            }
            remove(contest, IAward.MEDAL);
            AwardUtil.createMedalAwards(contest, gold, silver, bronze);
        }
        if (rules.containsKey("rank")) {
            int places = count(rules, "rank", eligible.length);
            remove(contest, IAward.RANK);
            AwardUtil.createRankAwards(contest, places);
        }
        if (rules.containsKey("groups")) {
            for (String id : rules.getJsonObject("groups").props.keySet()) {
                var group = contest.getGroupById(id);
                if (group == null) {
                    throw new IOException("找不到可颁奖的分组：" + id);
                }
                int members = (int) Arrays.stream(eligible).filter(t -> inGroup(t, id)).count();
                int places = count(rules.getJsonObject("groups"), id, members);
                Award template = new Award(IAward.GROUP, id, null, null, DisplayMode.LIST);
                var existing = contest.getAwardById(template.getId());
                if (existing != null) {
                    contest.remove(existing);
                }
                if (places > 0) {
                    template.setParameter("numPerGroup", Integer.toString(places));
                    AwardUtil.createGroupAwards(contest, template);
                    if (template.getTeamIds() != null && template.getTeamIds().length > 0) {
                        contest.add(template);
                    }
                }
            }
        }
    }

    private static int count(JsonObject source, String key, int max) throws IOException {
        int value = source.containsKey(key) ? source.getInt(key) : 0;
        if (value < 0 || value > max) {
            throw new IOException("奖项数量须为 0–" + max + " 的整数（" + key + "）。");
        }
        return value;
    }

    private static boolean inGroup(ITeam team, String id) {
        return team.getGroupIds() != null && Arrays.asList(team.getGroupIds()).contains(id);
    }

    private static void remove(Contest contest, IAward.AwardType type) {
        for (IAward award : contest.getAwards()) {
            if (type == null || award.getAwardType() == type) {
                contest.remove(award);
            }
        }
    }

    private static void replace(Contest contest, Object[] records) throws IOException {
        if (records == null) {
            throw new IOException("奖项文件须包含一个奖项数组。");
        }
        Set<String> eligible = Arrays.stream(AwardUtil.eligibleTeams(contest)).map(ITeam::getId).collect(Collectors.toSet());
        Set<String> ids = new HashSet<>();
        remove(contest, null);
        for (Object record : records) {
            if (!(record instanceof JsonObject data)) {
                throw new IOException("每个奖项须包含 ID、文案和获奖队伍。");
            }
            String id = (String) data.get("id");
            String citation = (String) data.get("citation");
            String display = (String) data.get("display_mode");
            if (id == null || id.isBlank() || !ids.add(id) || citation == null || citation.isBlank()) {
                throw new IOException("奖项 ID 必须唯一，奖项文案不能为空。");
            }
            Award award = new Award();
            Object[] teamIds = data.getArray("team_ids");
            if (teamIds == null || Arrays.stream(teamIds).anyMatch(team -> !eligible.contains(team))) {
                throw new IOException("奖项 " + id + " 含有无资格或找不到的队伍。");
            }
            if (display != null && Arrays.stream(DisplayMode.values()).noneMatch(mode -> mode.name().equalsIgnoreCase(display))) {
                throw new IOException("奖项 " + id + " 的展示方式无效。");
            }
            try {
                for (String key : data.props.keySet()) {
                    award.add(key, data.get(key));
                }
                if (teamIds != null) {
                    award.setTeamIds(Arrays.stream(teamIds).map(String.class::cast).distinct().toArray(String[]::new));
                }
            } catch (RuntimeException exception) {
                throw new IOException("奖项 " + id + " 格式无效。", exception);
            }
            contest.add(award);
        }
    }

    static void writeAward(JSONEncoder json, IAward award) {
        json.encode("id", award.getId());
        json.encode("citation", award.getCitation());
        json.encode("display_mode", award.getDisplayMode().name().toLowerCase(java.util.Locale.ROOT));
        json.openChildArray("team_ids");
        if (award.getTeamIds() != null) {
            for (String id : award.getTeamIds()) {
                json.encodeValue(id);
            }
        }
        json.closeArray();
        if (award.getParameters() != null && !award.getParameters().isEmpty()) {
            json.openChild("parameters");
            award.getParameters().forEach(json::encode);
            json.close();
        }
    }

    private static void inspect(JSONEncoder json, Contest contest) {
        ITeam[] eligible = AwardUtil.eligibleTeams(contest);
        Map<String, ITeam> byId = Arrays.stream(eligible).collect(Collectors.toMap(ITeam::getId, Function.identity()));
        json.encode("title", contest.getName());
        json.encode("official", eligible.length);
        json.encode("unofficial", (int) Arrays.stream(contest.getTeams()).filter(t -> t.isUnofficial() && !contest.isTeamHidden(t)).count());
        json.encode("problems", contest.getNumProblems());
        json.encode("frozen", (int) EngineCheck.frozenSubmissions(contest));
        json.openChildArray("groups");
        for (var group : contest.getGroups()) {
            int members = (int) Arrays.stream(eligible).filter(t -> inGroup(t, group.getId())).count();
            if (members > 0) {
                json.open();
                json.encode("id", group.getId());
                json.encode("name", group.getName());
                json.encode("eligible", members);
                json.close();
            }
        }
        json.closeArray();
        json.openChildArray("teams");
        for (ITeam team : eligible) {
            json.open();
            json.encode("id", team.getId());
            json.encode("name", team.getActualDisplayName());
            json.encode("rank", contest.getStanding(team).getRank());
            json.close();
        }
        json.closeArray();
        json.openChildArray("awards");
        for (IAward award : contest.getAwards()) {
            if (award.getDisplayMode() == DisplayMode.MESSAGE
                    || (award.getTeamIds() != null && Arrays.stream(award.getTeamIds()).anyMatch(byId::containsKey))) {
                json.open();
                writeAward(json, award);
                json.close();
            }
        }
        json.closeArray();
    }

    static void run(JSONEncoder json, File file, File changes, String format, Path export) throws Exception {
        DiskContestSource source = new DiskContestSource(file);
        try {
            Contest contest = EngineCheck.loadCompleted(source);
            load(contest, source.hasPackageAwards(), changes);
            if (export != null) {
                try (PrintWriter out = new PrintWriter(Files.newBufferedWriter(export))) {
                    if ("feed".equals(format)) {
                        new NDJSONFeedWriter(out).writeContest(contest);
                    } else {
                        JSONArrayWriter writer = new JSONArrayWriter(out);
                        writer.writePrelude();
                        boolean first = true;
                        for (IAward award : contest.getAwards()) {
                            if (!first) {
                                writer.writeSeparator();
                            }
                            writer.write(award);
                            first = false;
                        }
                        writer.writePostlude();
                    }
                    if (out.checkError()) {
                        throw new IOException("保存奖项失败。");
                    }
                }
            }
            inspect(json, contest);
        } finally {
            source.close();
        }
    }
}
