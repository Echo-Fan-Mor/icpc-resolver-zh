package org.icpc.tools.resolver.zh;

import java.io.File;
import java.io.IOException;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

import org.icpc.tools.contest.Trace;
import org.icpc.tools.contest.model.ITeam;
import org.icpc.tools.contest.model.feed.DiskContestSource;
import org.icpc.tools.contest.model.feed.ContestSource.ConnectionState;
import org.icpc.tools.contest.model.internal.Contest;

public final class EngineCheck {
    public static void main(String[] args) {
        Trace.init("ICPC Resolver data check", "check", args);
        int exitCode = 1;
        try {
            exitCode = check(new File(args[0]));
        } catch (IOException exception) {
            result(exception.getMessage());
        } catch (Exception exception) {
            exception.printStackTrace(System.err);
            result("无法读取比赛数据，请检查文件格式或打开日志。");
        }
        System.exit(exitCode);
    }

    private static int check(File file) throws Exception {
        DiskContestSource source = new DiskContestSource(file);
        try {
            Contest contest = loadCompleted(source);
            long hidden = frozenSubmissions(contest);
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

    static long frozenSubmissions(Contest contest) {
        Long freeze = contest.getFreezeDuration();
        return freeze == null || freeze <= 0 ? 0 : java.util.Arrays.stream(contest.getSubmissions())
                .filter(s -> s.getContestTime() >= contest.getDuration() - freeze).count();
    }

    static Contest loadCompleted(DiskContestSource source) throws Exception {
        var finished = new CountDownLatch(1);
        var failed = new AtomicBoolean();
        source.addListener(state -> {
            if (state == ConnectionState.FAILED) {
                failed.set(true);
                finished.countDown();
            } else if (state == ConnectionState.COMPLETE) {
                finished.countDown();
            }
        });
        Contest contest = source.loadContest(null);
        if (!finished.await(30, TimeUnit.SECONDS) || failed.get() || contest.getName() == null || contest.getNumTeams() == 0
                || contest.getNumProblems() == 0) {
            throw new IOException("数据不完整，请检查比赛信息、队伍及题目。");
        }
        if (!contest.getState().isFinal()) {
            throw new IOException("比赛尚未完结。请完成比赛后重新导出完整数据。");
        }
        long unjudged = java.util.Arrays.stream(contest.getSubmissions()).filter(s -> !contest.isJudged(s)).count();
        if (unjudged > 0) {
            throw new IOException("仍有 " + unjudged + " 条提交未判完，请重新导出完整数据。");
        }
        source.applyPackageAwards();
        return contest;
    }

    private static void result(String message) {
        System.out.println("ZH_RESULT\t" + message);
    }
}
