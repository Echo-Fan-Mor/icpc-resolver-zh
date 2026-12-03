package org.icpc.tools.resolver.zh;

import java.io.File;
import java.io.IOException;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.icpc.tools.contest.model.IAward;
import org.icpc.tools.contest.model.IContest.ScoreboardType;
import org.icpc.tools.contest.model.IJudgement;
import org.icpc.tools.contest.model.IProblem;
import org.icpc.tools.contest.model.ITeam;
import org.icpc.tools.contest.model.Status;
import org.icpc.tools.contest.model.feed.DiskContestSource;
import org.icpc.tools.contest.model.feed.JSONEncoder;
import org.icpc.tools.contest.model.internal.Contest;
import org.icpc.tools.contest.model.internal.ResolverPresentation;
import org.icpc.tools.contest.model.internal.ResolverSelection;
import org.icpc.tools.contest.model.resolver.ResolutionUtil.ResolutionStep;
import org.icpc.tools.contest.model.resolver.ResolverLogic;
import org.icpc.tools.contest.model.resolver.SelectType;
import org.icpc.tools.contest.model.util.AwardUtil;

/** Streams scoreboard and ceremony changes from the desktop resolver. */
public final class WebResolver {
    private static final String PREFIX = "ZH_WEB\t";
    private static final long MINUTE = 60_000;

    private record Cell(String id, String status, int wrong, int pending, long minute, double score) { }

    private record Row(String id, int rank, int officialPosition, int solved, long penalty, double score, List<Cell> cells) { }

    private final PrintWriter output = new PrintWriter(System.out, true, StandardCharsets.UTF_8);
    private Map<String, Row> previous = Map.of();
    private List<String> previousOrder = List.of();

    public static void main(String[] args) {
        WebResolver writer = new WebResolver();
        try {
            if (args.length < 1 || args.length > 5) {
                throw new IOException("请选择一份已完赛的 Event Feed 或比赛包。");
            }
            File file = new File(args[0]);
            if (args.length > 1 && "awards".equals(args[1])) {
                StringWriter buffer = new StringWriter();
                JSONEncoder json = new JSONEncoder(new PrintWriter(buffer));
                json.open();
                json.encode("type", "awards");
                WebAwards.run(json, file, args.length > 2 && !args[2].isEmpty() ? new File(args[2]) : null,
                        args.length > 3 ? args[3] : null, args.length > 4 ? Path.of(args[4]) : null);
                json.close();
                writer.output.println(PREFIX + buffer);
            } else {
                DiskContestSource source = new DiskContestSource(file);
                try {
                    Contest contest = EngineCheck.loadCompleted(source);
                    WebAwards.load(contest, source.hasPackageAwards(), args.length > 2 ? new File(args[2]) : null);
                    writer.run(contest, args.length > 1 && "ceremony".equals(args[1]));
                } finally {
                    source.close();
                }
            }
        } catch (Exception exception) {
            exception.printStackTrace(System.err);
            JSONEncoder json = writer.line("error");
            json.encode("message", exception instanceof IOException ? exception.getMessage() : "Resolver 无法生成揭榜步骤，请检查比赛数据。");
            writer.end(json);
            System.exit(1);
        }
        System.exit(0);
    }

    private void run(Contest input, boolean ceremony) throws IOException {
        Contest finalized = ResolverLogic.filter(input);
        ResolverLogic resolver = new ResolverLogic(finalized, false, ceremony);
        List<ResolutionStep> steps = resolver.resolveFrom(false);
        Contest current = resolver.getFrozenContest().clone(false);
        if (current.getOrderedTeams().length == 0) {
            throw new IOException("揭榜数据中没有可展示的队伍。");
        }
        boolean started = false;
        boolean showingAward = false;
        List<IAward> teamAwards = new ArrayList<>();
        String teamId = null;
        String problemId = null;
        for (ResolutionStep step : steps) {
            if (step instanceof IJudgement judgement) {
                current.add(judgement);
                continue;
            }
            if (ceremony && step instanceof IAward award) {
                teamAwards.add(award);
                continue;
            }
            if (ceremony && step instanceof ResolverPresentation slide) {
                if (!started && slide.p == ResolverPresentation.Presentations.SCOREBOARD) {
                    emitInitial(current, finalized);
                    started = true;
                }
                switch (slide.p) {
                    case TEAM_AWARD, TEAM_LIST, TEAM_PHOTOS, MESSAGE -> {
                        if (!started) {
                            emitInitial(current, finalized);
                            started = true;
                        }
                        if (slide.getTeamId() != null || slide.getAwardId() != null || slide.getMessage() != null) {
                            emitAward(slide, finalized, teamAwards);
                            showingAward = true;
                        }
                        teamAwards.clear();
                    }
                    case SCOREBOARD -> {
                        if (showingAward) {
                            end(line("board"));
                            showingAward = false;
                        }
                    }
                    default -> { }
                }
                continue;
            }
            if (!(step instanceof ResolverSelection selection) || selection.submissionId != null) {
                continue;
            }

            if (problemId != null) {
                emitFrame("reveal", current, teamId, problemId);
                problemId = null;
                if (selection.getProblemId() == null) {
                    // The resolver emits this deselection immediately after committing a problem.
                    continue;
                }
            }

            String[] selected = selection.getTeamIds();
            if (selected == null || selected.length != 1 || selection.getSelectType() != SelectType.NORMAL) {
                continue;
            }
            if (!started) {
                emitInitial(current, finalized);
                started = true;
            }
            if (!selected[0].equals(teamId)) {
                teamId = selected[0];
                emitFocus("focus", teamId, null);
            }
            if (selection.getProblemId() != null) {
                problemId = selection.getProblemId();
                emitFocus("problem", teamId, problemId);
            }
        }
        if (!started) {
            emitInitial(current, finalized);
        }
        if (problemId != null) {
            emitFrame("reveal", current, teamId, problemId);
        }
        // The published final board comes from the same filtered, finalized source.
        emitFrame("finish", finalized, null, null);
    }

    private void emitInitial(Contest contest, Contest finalized) {
        JSONEncoder json = line("initial");
        json.openChild("contest");
        json.encode("id", contest.getId());
        json.encode("title", contest.getName());
        json.encode("scoreBased", contest.getScoreboardType() == ScoreboardType.SCORE);
        json.close();
        json.openChildArray("medalCounts");
        for (int count : AwardUtil.getMedalCounts(finalized)) {
            json.encodeValue(count);
        }
        json.closeArray();

        json.openChildArray("problems");
        for (IProblem problem : contest.getProblems()) {
            json.open();
            json.encode("id", problem.getId());
            json.encode("label", problem.getLabel() == null ? problem.getId() : problem.getLabel());
            json.encode("name", problem.getName());
            json.close();
        }
        json.closeArray();

        Map<String, Row> rows = collect(contest);
        json.openChildArray("rows");
        for (ITeam team : contest.getOrderedTeams()) {
            json.open();
            json.encode("name", team.getActualDisplayName());
            var organization = contest.getOrganizationById(team.getOrganizationId());
            json.encode("organization", organization == null ? "" : organization.getName());
            if (organization != null) {
                json.encode("organizationId", organization.getId());
            }
            json.encode("unofficial", team.isUnofficial());
            encodeRow(json, rows.get(team.getId()), null);
            json.close();
        }
        json.closeArray();
        end(json);
        previous = rows;
        previousOrder = List.copyOf(rows.keySet());
    }

    private void emitAward(ResolverPresentation slide, Contest contest, List<IAward> teamAwards) {
        JSONEncoder json = line("award");
        String caption = slide.getMessage();
        String[] ids = new String[0];
        if (slide.getTeamId() != null) {
            ids = new String[] { slide.getTeamId() };
            if (!teamAwards.isEmpty()) {
                caption = teamAwards.stream().map(IAward::getCitation).filter(java.util.Objects::nonNull)
                        .collect(java.util.stream.Collectors.joining(" · "));
            }
        } else if (slide.getAwardId() != null) {
            IAward award = contest.getAwardById(slide.getAwardId());
            if (award != null) {
                caption = award.getCitation();
                ids = award.getTeamIds();
            }
        }
        json.encode("title", caption == null ? "获奖队伍" : caption);
        json.encode("photos", slide.p == ResolverPresentation.Presentations.TEAM_AWARD
                || slide.p == ResolverPresentation.Presentations.TEAM_PHOTOS);
        json.openChildArray("teamIds");
        if (ids != null) {
            Arrays.stream(ids).filter(id -> {
                ITeam team = contest.getTeamById(id);
                return team != null && !team.isUnofficial() && !contest.isTeamHidden(team);
            }).forEach(json::encodeValue);
        }
        json.closeArray();
        end(json);
    }

    private void emitFocus(String type, String teamId, String problemId) {
        JSONEncoder json = line(type);
        json.encode("teamId", teamId);
        if (problemId != null) {
            json.encode("problemId", problemId);
        }
        end(json);
    }

    private void emitFrame(String type, Contest contest, String teamId, String problemId) {
        Map<String, Row> rows = collect(contest);
        List<String> order = List.copyOf(rows.keySet());
        JSONEncoder json = line(type);
        if (teamId != null) {
            json.encode("teamId", teamId);
            json.encode("problemId", problemId);
        }
        if (!previousOrder.equals(order)) {
            json.openChildArray("order");
            order.forEach(json::encodeValue);
            json.closeArray();
        }
        json.openChildArray("rows");
        for (Row row : rows.values()) {
            Row before = previous.get(row.id());
            if (!row.equals(before)) {
                json.open();
                encodeRow(json, row, before);
                json.close();
            }
        }
        json.closeArray();
        end(json);
        previous = rows;
        previousOrder = order;
    }

    private static Map<String, Row> collect(Contest contest) {
        IProblem[] problems = contest.getProblems();
        boolean scoreBased = contest.getScoreboardType() == ScoreboardType.SCORE;
        Map<String, Row> rows = new LinkedHashMap<>();
        for (ITeam team : contest.getOrderedTeams()) {
            var standing = contest.getStanding(team);
            List<Cell> cells = new ArrayList<>();
            for (int i = 0; i < problems.length; i++) {
                var result = contest.getResult(team, i);
                if (result.getStatus() == Status.UNATTEMPTED) {
                    continue;
                }
                String status = switch (result.getStatus()) {
                    case SUBMITTED -> "pending";
                    case FAILED -> "rejected";
                    case SOLVED -> scoreBased && problems[i].getMaxScore() != null && result.getScore() < problems[i].getMaxScore()
                            ? "partial" : result.isFirstToSolve() ? "first" : "accepted";
                    case UNATTEMPTED -> throw new IllegalStateException();
                };
                int wrong = Math.max(0, result.getNumJudged() - (result.getStatus() == Status.SOLVED ? 1 : 0));
                cells.add(new Cell(problems[i].getId(), status, wrong, result.getNumPending(),
                        Math.max(0, result.getContestTime() / MINUTE), result.getScore()));
            }
            rows.put(team.getId(), new Row(team.getId(), team.isUnofficial() ? 0 : standing.getRank(), standing.getOfficialPosition(),
                    standing.getNumSolved(), standing.getTime() / MINUTE, standing.getScore(), cells));
        }
        return rows;
    }

    private static void encodeRow(JSONEncoder json, Row row, Row before) {
        json.encode("id", row.id());
        json.encode("officialPosition", row.officialPosition());
        if (row.rank() == 0) {
            json.encode("rank");
        } else {
            json.encode("rank", row.rank());
        }
        json.encode("solved", row.solved());
        json.encode("penaltyMinutes", row.penalty());
        json.encodePrimitive("score", Double.toString(row.score()));
        if (before == null || !before.cells().equals(row.cells())) {
            json.openChildArray("cells");
            for (Cell cell : row.cells()) {
                json.open();
                json.encode("problemId", cell.id());
                json.encode("status", cell.status());
                json.encode("wrong", cell.wrong());
                json.encode("pending", cell.pending());
                json.encode("minute", cell.minute());
                json.encodePrimitive("score", Double.toString(cell.score()));
                json.close();
            }
            json.closeArray();
        }
    }

    private JSONEncoder line(String type) {
        output.print(PREFIX);
        JSONEncoder json = new JSONEncoder(output);
        json.open();
        json.encode("type", type);
        return json;
    }

    private void end(JSONEncoder json) {
        json.close();
        output.println();
    }
}
