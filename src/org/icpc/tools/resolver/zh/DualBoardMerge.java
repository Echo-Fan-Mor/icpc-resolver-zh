package org.icpc.tools.resolver.zh;

import static org.icpc.tools.contest.model.IContestObject.ContestType.GROUP;
import static org.icpc.tools.contest.model.IContestObject.ContestType.JUDGEMENT;
import static org.icpc.tools.contest.model.IContestObject.ContestType.LANGUAGE;
import static org.icpc.tools.contest.model.IContestObject.ContestType.ORGANIZATION;
import static org.icpc.tools.contest.model.IContestObject.ContestType.PERSON;
import static org.icpc.tools.contest.model.IContestObject.ContestType.RUN;
import static org.icpc.tools.contest.model.IContestObject.ContestType.SUBMISSION;
import static org.icpc.tools.contest.model.IContestObject.ContestType.TEAM;

import java.io.IOException;
import java.io.PrintWriter;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import org.icpc.tools.contest.Trace;
import org.icpc.tools.contest.model.IContestObject;
import org.icpc.tools.contest.model.IContestObject.ContestType;
import org.icpc.tools.contest.model.IJudgement;
import org.icpc.tools.contest.model.IPerson;
import org.icpc.tools.contest.model.IProblem;
import org.icpc.tools.contest.model.IRun;
import org.icpc.tools.contest.model.ISubmission;
import org.icpc.tools.contest.model.ITeam;
import org.icpc.tools.contest.model.feed.DiskContestSource;
import org.icpc.tools.contest.model.feed.NDJSONFeedWriter;
import org.icpc.tools.contest.model.internal.Contest;
import org.icpc.tools.contest.model.internal.ContestObject;
import org.icpc.tools.contest.model.util.AwardUtil;

public final class DualBoardMerge {
    public static void main(String[] args) {
        Trace.init("ICPC Resolver dual-board merge", "dual-board", args);
        try {
            if (args.length != 3) {
                throw new IllegalArgumentException("需要正式榜、打星榜和合并结果的三个文件路径。");
            }
            Path output = Path.of(args[2]);
            String result = merge(Path.of(args[0]), Path.of(args[1]), output);
            System.out.println("ZH_RESULT\t" + result);
        } catch (Exception exception) {
            exception.printStackTrace(System.err);
            System.out.println("ZH_RESULT\t合并失败。" + exception.getMessage());
            System.exit(1);
        }
    }

    static String merge(Path officialFile, Path starFile, Path output) throws Exception {
        if (Files.mismatch(officialFile, starFile) == -1) {
            throw new IllegalArgumentException("请分别选择正式榜和打星榜文件。");
        }
        if (Files.exists(output)) {
            throw new IllegalArgumentException("输出文件已存在，请另选文件名。");
        }
        Contest official = read(officialFile, "正式榜");
        Contest stars = read(starFile, "打星榜");
        if (Arrays.stream(official.getTeams()).anyMatch(ITeam::isUnofficial)) {
            throw new IllegalArgumentException("正式榜文件已包含打星队伍，请选择单独的正式榜。");
        }
        int numOfficial = AwardUtil.eligibleTeams(official).length;
        if (numOfficial == 0) {
            throw new IllegalArgumentException("正式榜没有可显示的队伍。");
        }
        Map<String, String> problems = matchProblems(official, stars);
        addStarEntries(official, stars, problems);
        save(official, output.toAbsolutePath());
        return "已合并 " + numOfficial + " 支正式队伍和 " + stars.getNumTeams() + " 支打星队伍，可检查数据或开始滚榜。";
    }

    private static Contest read(Path file, String label) throws Exception {
        var source = new DiskContestSource(file.toFile());
        try {
            Contest contest = source.loadContest(null);
            if (!source.waitForContest(10_000) || contest.getName() == null || contest.getNumProblems() == 0
                    || contest.getNumTeams() == 0 || !contest.getState().isFinal()) {
                throw new IllegalArgumentException(label + "必须是包含比赛、队伍、题目和结束状态的完整 Event Feed。");
            }
            for (ISubmission s : contest.getSubmissions()) {
                if (contest.getTeamById(s.getTeamId()) == null || contest.getProblemById(s.getProblemId()) == null
                        || !contest.isJudged(s)) {
                    throw new IllegalArgumentException(label + "存在缺少队伍、题目或最终判题结果的提交。");
                }
            }
            return contest;
        } finally {
            source.close();
        }
    }

    private static Map<String, String> matchProblems(Contest official, Contest stars) {
        if (official.getStartTime() == null || !official.getStartTime().equals(stars.getStartTime())
                || official.getDuration() != stars.getDuration()
                || official.getScoreboardType() != stars.getScoreboardType()
                || !Objects.equals(official.getPenaltyTime(), stars.getPenaltyTime())
                || !Objects.equals(official.getFreezeDuration(), stars.getFreezeDuration())) {
            throw new IllegalArgumentException("两个榜的开赛时间、时长、赛制、罚时和封榜设置必须一致。");
        }
        IProblem[] first = official.getProblems();
        IProblem[] second = stars.getProblems();
        if (first.length != second.length) {
            throw new IllegalArgumentException("两个榜的题目数量不一致。");
        }
        Map<String, IProblem> byLabel = new HashMap<>();
        for (IProblem problem : first) {
            byLabel.put(problem.getLabel(), problem);
        }
        Map<String, String> matches = new HashMap<>();
        for (IProblem guestProblem : second) {
            IProblem problem = byLabel.remove(guestProblem.getLabel());
            if (problem == null || !Objects.equals(problem.getName(), guestProblem.getName())
                    || !Objects.equals(problem.getMaxScore(), guestProblem.getMaxScore())) {
                throw new IllegalArgumentException("两个榜的题号、题名或满分不一致。");
            }
            matches.put(guestProblem.getId(), problem.getId());
        }
        return matches;
    }

    private static void addStarEntries(Contest output, Contest stars, Map<String, String> problems) {
        for (IContestObject language : stars.getObjects(LANGUAGE)) {
            if (output.getObjectByTypeAndId(LANGUAGE, language.getId()) == null) {
                output.add(language);
            }
        }
        for (var type : stars.getJudgementTypes()) {
            var old = output.getJudgementTypeById(type.getId());
            if (old == null) {
                output.add(type);
            } else if (old.isSolved() != type.isSolved() || old.isPenalty() != type.isPenalty()) {
                throw new IllegalArgumentException("两个榜的判题类型定义不一致（" + type.getId() + "）。");
            }
        }

        Map<String, String> teams = newIds(output, stars, TEAM);
        Map<String, String> groups = newIds(output, stars, GROUP);
        Map<String, String> organizations = newIds(output, stars, ORGANIZATION);
        Map<String, String> persons = newIds(output, stars, PERSON);
        Map<String, String> submissions = newIds(output, stars, SUBMISSION);
        Map<String, String> judgements = newIds(output, stars, JUDGEMENT);
        Map<String, String> runs = newIds(output, stars, RUN);

        for (IContestObject group : stars.getObjects(GROUP)) {
            output.add(copy(group, groups));
        }
        for (IContestObject organization : stars.getObjects(ORGANIZATION)) {
            output.add(copy(organization, organizations));
        }
        for (ITeam team : stars.getTeams()) {
            ContestObject entry = copy(team, teams);
            entry.add("unofficial", true);
            entry.add("hidden", false);
            entry.add("organization_id", organizations.get(team.getOrganizationId()));
            if (team.getGroupIds() != null) {
                entry.add("group_ids", remap(team.getGroupIds(), groups));
            }
            output.add(entry);
        }
        for (IPerson person : stars.getPersons()) {
            ContestObject entry = copy(person, persons);
            if (person.getTeamIds() != null) {
                entry.add("team_ids", remap(person.getTeamIds(), teams));
            }
            output.add(entry);
        }
        for (ISubmission submission : stars.getSubmissions()) {
            ContestObject entry = copy(submission, submissions);
            entry.add("team_id", teams.get(submission.getTeamId()));
            entry.add("problem_id", problems.get(submission.getProblemId()));
            output.add(entry);
        }
        for (IJudgement judgement : stars.getJudgements()) {
            if (submissions.containsKey(judgement.getSubmissionId())) {
                ContestObject entry = copy(judgement, judgements);
                entry.add("submission_id", submissions.get(judgement.getSubmissionId()));
                output.add(entry);
            }
        }
        for (IContestObject object : stars.getObjects(RUN)) {
            IRun run = (IRun) object;
            if (output.getObjectByTypeAndId(JUDGEMENT, judgements.get(run.getJudgementId())) != null) {
                ContestObject entry = copy(run, runs);
                entry.add("judgement_id", judgements.get(run.getJudgementId()));
                output.add(entry);
            }
        }
    }

    private static Map<String, String> newIds(Contest output, Contest stars, ContestType type) {
        Set<String> used = new HashSet<>();
        for (IContestObject object : output.getObjects(type)) {
            used.add(object.getId());
        }
        Map<String, String> result = new HashMap<>();
        for (IContestObject object : stars.getObjects(type)) {
            String base = "star-" + object.getId();
            String id = base;
            for (int suffix = 2; !used.add(id); suffix++) {
                id = base + "-" + suffix;
            }
            result.put(object.getId(), id);
        }
        return result;
    }

    private static ContestObject copy(IContestObject original, Map<String, String> ids) {
        ContestObject copy = (ContestObject) ((ContestObject) original).clone();
        copy.add("id", ids.get(original.getId()));
        return copy;
    }

    private static String[] remap(String[] values, Map<String, String> ids) {
        return Arrays.stream(values).map(ids::get).filter(Objects::nonNull).toArray(String[]::new);
    }

    private static void save(Contest contest, Path output) throws IOException {
        Path staging = Files.createTempFile(output.getParent(), ".resolver-merge-", ".ndjson");
        try {
            try (var writer = new PrintWriter(Files.newBufferedWriter(staging))) {
                new NDJSONFeedWriter(writer).writeContest(contest);
                if (writer.checkError()) {
                    throw new IOException("无法写入合并结果。");
                }
            }
            Files.move(staging, output);
        } finally {
            Files.deleteIfExists(staging);
        }
    }
}
