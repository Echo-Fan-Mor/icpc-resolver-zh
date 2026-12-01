package org.icpc.tools.resolver.zh;

import java.io.File;

import org.icpc.tools.contest.Trace;
import org.icpc.tools.contest.model.ITeam;
import org.icpc.tools.contest.model.feed.DiskContestSource;

public final class EngineCheck {
    public static void main(String[] args) {
        Trace.init("ICPC Resolver data check", "check", args);
        int exitCode = 1;
        try {
            exitCode = check(new File(args[0]));
        } catch (Exception exception) {
            exception.printStackTrace(System.err);
            result("无法读取比赛数据，请检查文件格式或打开日志。");
        }
        System.exit(exitCode);
    }

    private static int check(File file) throws Exception {
        DiskContestSource source = new DiskContestSource(file);
        try {
            var contest = source.loadContest(null);
            if (!source.waitForContest(10_000) || contest.getName() == null || contest.getNumTeams() == 0
                    || contest.getNumProblems() == 0) {
                return error("数据不完整，请检查比赛信息、队伍及题目。");
            }
            if (!contest.getState().isFinal()) {
                return error("比赛尚未完结。请完成比赛后重新导出完整数据。");
            }
            long unjudged = java.util.Arrays.stream(contest.getSubmissions()).filter(s -> !contest.isJudged(s))
                    .count();
            if (unjudged > 0) {
                return error("仍有 " + unjudged + " 条提交未判完，请重新导出完整数据。");
            }
            Long freeze = contest.getFreezeDuration();
            long hidden = freeze == null || freeze <= 0 ? 0 : java.util.Arrays.stream(contest.getSubmissions())
                    .filter(s -> s.getContestTime() >= contest.getDuration() - freeze).count();
            String freezeInfo = hidden == 0 ? "没有封榜后提交" : "封榜后提交 " + hidden + " 条";
            var visible = java.util.Arrays.stream(contest.getTeams()).filter(team -> !contest.isTeamHidden(team)).toList();
            long stars = visible.stream().filter(ITeam::isUnofficial).count();
            String teams = stars == 0 ? contest.getNumTeams() + " 支队伍"
                    : (visible.size() - stars) + " 支正式队伍 + " + stars + " 支打星队伍";
            result(contest.getName().replaceAll("\\s+", " ") + "  ·  " + teams + "  ·  "
                    + contest.getNumProblems() + " 道题  ·  " + freezeInfo + "  ·  " + contest.getAwards().length + " 个奖项");
            return 0;
        } finally {
            source.close();
        }
    }

    private static int error(String message) {
        result(message);
        return 1;
    }

    private static void result(String message) {
        System.out.println("ZH_RESULT\t" + message);
    }
}
