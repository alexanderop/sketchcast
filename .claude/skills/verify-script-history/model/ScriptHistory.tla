---------------------------- MODULE ScriptHistory ----------------------------
(***************************************************************************)
(* Every order in which the editor, the chat agent and its file watcher    *)
(* can change one video's script.json, its .history and its .redo.         *)
(*                                                                         *)
(* One label = one `yield*` in the code: a step another fiber cannot cut.  *)
(* Code: apps/server/src/history/ScriptHistory.ts (remember, settle,       *)
(* notice, follow, push, pop, restore, announce),                          *)
(* apps/server/src/editor/Editor.ts (saveScript),                          *)
(* apps/server/src/chat/AgentChat.ts (converse, end),                      *)
(* apps/web/src/Editor.commands.ts (SaveScript and RunJob are two queues). *)
(*                                                                         *)
(* A text of script.json is [by, n, ok]: the n-th text `by` wrote, and     *)
(* whether it parses. Same record = same text.                             *)
(***************************************************************************)
EXTENDS Naturals, Sequences, FiniteSets, TLC

CONSTANTS MaxSaves, MaxRestores, AgentTurns, MaxAgentWrites, MaxTicks,
  \* TRUE: every read of the clock is a new millisecond, so two pushes never pick one stamp.
  FreshMillis

Saver == "saver"      \* the SaveScript queue of an open editor
Restorer == "undo"    \* the RunJob queue: Undo and Redo
Agent == "agent"      \* one chat turn: AgentChat.converse, then end
Watcher == "watcher"  \* history.follow(name, "claude"), forked by the turn
Clock == "clock"      \* Clock.currentTimeMillis, which push reads

\* Snapshot files are named `<stamp>-<label>.json` and sorted by name.
LabelRank(l) == CASE l = "claude" -> 0 [] l = "redo" -> 1 [] l = "you" -> 2 [] OTHER -> 3
Key(f) == f.stamp * 4 + LabelRank(f.label)
Newest(S) == CHOOSE f \in S : \A g \in S : Key(g) <= Key(f)
MaxStamp(S) == IF S = {} THEN 0 ELSE Newest(S).stamp
SameName(f, g) == f.stamp = g.stamp /\ f.label = g.label
Max(a, b) == IF a > b THEN a ELSE b

NoText == [by |-> "none", n |-> 0, ok |-> FALSE]
NoFile == [stamp |-> 0, label |-> "none", text |-> NoText]
\* What a read of script.json saw, and (ghost) which landed changes were in it.
NoRead == [text |-> NoText, covers |-> {}]

(* --algorithm ScriptHistory
variables
  script = [by |-> "init", n |-> 0, ok |-> TRUE],
  dirs = [d \in {"past", "future"} |-> {}],   \* .history and .redo
  now = 1,
  \* `baselines` in ScriptHistory.ts: the script as it was last announced.
  baseline = NoText, hasBaseline = FALSE,
  following = FALSE, watcherWoken = FALSE,
  made = [p \in {Saver, Restorer, Agent} |-> NoFile],
  nothing = [p \in {Restorer, Agent} |-> FALSE],   \* restore ended in NothingToRestore
  \* Ghosts, read only by the properties. `pending`: changes that landed and were not announced.
  pending = {},
  missing = "", misattributed = FALSE, unannounced = FALSE,
  outOfOrder = FALSE, overwritten = FALSE, revertLeftBroken = FALSE, revertTookOther = FALSE,
  turnSnap = NoFile;   \* the snapshot the chat turn took when it started

define
  Exists(d, f) == \E g \in dirs[d] : SameName(g, f)
  FileIn(d, f) == CHOOSE g \in dirs[d] : SameName(g, f)
  Read == [text |-> script, covers |-> pending]
  Older(x) == pending \intersect x.covers
end define;

\* fs.writeFile / fs.copyFile onto script.json. The watcher sees every write while a turn runs.
macro write(text, by) begin
  if text # script /\ text.ok then
    pending := pending \union {[text |-> text, by |-> by]};
  end if;
  script := text;
  if following then watcherWoken := TRUE end if;
end macro;

\* `baselines.set(name, yield* read(script))` without announcing: in remember and in restore.
\* Dropping your own change is fine; dropping someone else's means nobody shows it to you.
macro rebase(by) begin
  if (\E p \in pending : p.by # by) /\ script # baseline then unannounced := TRUE end if;
  pending := {};
  baseline := script;
  hasBaseline := TRUE;
end macro;

\* ScriptHistory.ts `announce(name, by, now)`, on what an earlier read `x` saw.
macro announce(by, x) begin
  if ~hasBaseline \/ ~x.text.ok then
    \* the first look only sets the baseline; a text that does not parse is left for the next
    if x.text.ok then
      if \E p \in Older(x) : p.by # by then unannounced := TRUE end if;
      pending := pending \ Older(x);
      baseline := x.text;
      hasBaseline := TRUE;
    end if;
  elsif baseline # x.text then
    if ~baseline.ok then
      \* editsBetween of a text that does not parse is []: nothing is published.
      if \E p \in Older(x) : p.by # by then unannounced := TRUE end if;
    elsif \E p \in Older(x) : p.by # by then
      misattributed := TRUE;
    end if;
    pending := pending \ Older(x);
    baseline := x.text;
  else
    pending := pending \ Older(x);
  end if;
end macro;

\* ScriptHistory.ts `push(dir, script, label)`.
procedure push(dir, label)
variables stamp = 0;
begin
PushList:
  \* makeDirectory, snapshots(dir), Clock.currentTimeMillis
  stamp := Max(now, MaxStamp(dirs[dir]) + 1);
  if FreshMillis then now := now + 1 end if;
PushCopy:
  \* fs.copyFile(script, `${stamp}-${label}.json`)
  with f = [stamp |-> stamp, label |-> label, text |-> script] do
    if \E g \in dirs[dir] : SameName(f, g) then overwritten := TRUE end if;
    if \E g \in dirs[dir] : Key(g) > Key(f) then outOfOrder := TRUE end if;
    dirs[dir] := {g \in dirs[dir] : ~SameName(f, g)} \union {f};
    made[self] := f;
  end with;
  return;
end procedure;

\* ScriptHistory.ts `restore(direction)` and `revert`, both through `putBack`: undo is
\* (past, future, "redo"), redo is (future, past, "you"). `only` is revert's snapshot, or NoFile.
procedure restore(from, to, label, by, only)
variables last = NoFile, seen = NoRead;
begin
RestoreList:
  \* restore: (yield* snapshots(from)).at(-1); revert: snapshots(past).includes(snapshot);
  \* none is NothingToRestore
  if only = NoFile /\ dirs[from] # {} then
    last := Newest(dirs[from]);
  elsif only # NoFile /\ Exists(from, only) then
    last := only;
  else
    nothing[self] := TRUE;
    return;
  end if;
RestoreRebase:
  \* const before = yield* read(script); baselines.set(name, before); then push
  rebase(by);
  call push(to, label);
RestoreCopy:
  \* pop: fs.copyFile(last, script), Effect.orDie
  made[self] := NoFile;
  if ~Exists(from, last) then
    missing := "restore copies a snapshot that is gone"; return;
  else
    write(FileIn(from, last).text, by);
    if by = "claude" then
      \* AgentChat.end puts back "the old one": the script from before the turn
      if ~FileIn(from, last).text.ok then revertLeftBroken := TRUE end if;
      if ~SameName(last, turnSnap) then revertTookOther := TRUE end if;
    end if;
  end if;
RestoreRemove:
  \* pop: fs.remove(last), Effect.orDie
  if ~Exists(from, last) then
    missing := "restore removes a snapshot that is gone"; return;
  else
    dirs[from] := {g \in dirs[from] : ~SameName(g, last)};
  end if;
RestoreRead:
  seen := Read;
RestoreAnnounce:
  announce(by, seen);
  return;
end procedure;

\* Editor.ts `saveScript`: remember, library.save, settle. One at a time (SaveScript queue).
fair process saver = Saver
variables saves = 0, snap = NoFile, before = NoText, after = NoRead;
begin
SaveLoop:
  while saves < MaxSaves do
    \* remember: fs.remove(future, recursive, force), then push
    saves := saves + 1;
    dirs["future"] := {};
    call push("past", "you");
SaveRebase:
    snap := made[Saver];
    made[Saver] := NoFile;
    rebase("you");
SaveWrite:
    \* library.save writes only a script without problems
    either
      write([by |-> "you", n |-> saves, ok |-> TRUE], "you");
    or
      skip;
    end either;
SaveRead:
    \* settle: read(snapshot), read(script), Effect.orDie
    if ~Exists("past", snap) then
      missing := "settle of a save reads a snapshot that is gone";
    else
      before := FileIn("past", snap).text;
      after := Read;
    end if;
SaveAnnounce:
    announce("you", after);
SaveDrop:
    \* settle: an unchanged script drops its snapshot, fs.remove, Effect.orDie
    if before = after.text then
      if ~Exists("past", snap) then
        missing := "settle of a save removes a snapshot that is gone";
      else
        dirs["past"] := {g \in dirs["past"] : ~SameName(g, snap)};
      end if;
    end if;
    snap := NoFile; before := NoText; after := NoRead;
  end while;
end process;

\* RunJob queue: the owner's Undo and Redo, one at a time.
fair process restorer = Restorer
variables restores = 0;
begin
RestoreLoop:
  while restores < MaxRestores do
    restores := restores + 1;
    nothing[Restorer] := FALSE;
    either
      call restore("past", "future", "redo", "you", NoFile);
    or
      call restore("future", "past", "you", "you", NoFile);
    end either;
  end while;
end process;

\* AgentChat.ts: one chat turn. The agent writes script.json itself.
fair process agent = Agent
variables writes = 0, asnap = NoFile, abefore = NoText, aafter = NoRead, reverted = FALSE;
begin
TurnForget:
  \* remember: fs.remove(future, recursive, force), then push
  await AgentTurns > 0;
  dirs["future"] := {};
  call push("past", "claude");
TurnRebase:
  \* remember returns, then Effect.forkScoped(history.follow(name, "claude")) with no yield between
  asnap := made[Agent];
  turnSnap := made[Agent];
  made[Agent] := NoFile;
  rebase("claude");
  following := TRUE;
TurnWork:
  while writes < MaxAgentWrites do
    writes := writes + 1;
    either
      write([by |-> "claude", n |-> writes, ok |-> TRUE], "claude");
    or
      \* a file the agent left half done, or that the check refuses
      write([by |-> "claude", n |-> writes, ok |-> FALSE], "claude");
    end either;
  end while;
EndRead:
  \* end: history.settle(name, snapshot): read(snapshot), read(script), Effect.orDie
  if ~Exists("past", asnap) then
    missing := "settle at the end of a chat turn reads a snapshot that is gone";
  else
    abefore := FileIn("past", asnap).text;
    aafter := Read;
  end if;
EndAnnounce:
  announce("claude", aafter);
EndDrop:
  if abefore = aafter.text then
    if ~Exists("past", asnap) then
      missing := "settle at the end of a chat turn removes a snapshot that is gone";
    else
      dirs["past"] := {g \in dirs["past"] : ~SameName(g, asnap)};
    end if;
  end if;
  asnap := NoFile; abefore := NoText; aafter := NoRead;
EndCheck:
  \* states.read(name) fails with ScriptUnreadable: history.revert(name, snapshot, "claude")
  if ~script.ok then
    reverted := TRUE;
    call restore("past", "future", "redo", "claude", turnSnap);
  end if;
TurnDone:
  \* states.read after the revert; then the stream ends, its scope closes, the follow fiber stops
  if reverted /\ nothing[Agent] then
    missing := "the chat turn's revert finds no snapshot: history.revert fails, Effect.orDie";
  end if;
  following := FALSE;
  watcherWoken := FALSE;
end process;

\* ScriptHistory.ts `follow`: after a write to script.json (debounced), notice(name, "claude").
fair process watcher = Watcher
variables wseen = NoRead;
begin
WatchWake:
  await watcherWoken;
  watcherWoken := FALSE;
  wseen := Read;
WatchNotice:
  if following then announce("claude", wseen) end if;
  wseen := NoRead;
  goto WatchWake;
end process;

fair process clock = Clock
begin
Tick:
  await ~FreshMillis;
Ticking:
  while now < MaxTicks do now := now + 1 end while;
end process;

end algorithm; *)
\* BEGIN TRANSLATION
\* END TRANSLATION

-----------------------------------------------------------------------------
(* The promises. Each sentence is what a person loses when it breaks.       *)

\* Settle and pop never read or remove a snapshot file another fiber removed,
\* and a revert always finds one (each is Effect.orDie: the request dies).
NoMissingSnapshot == missing = ""

\* Undo restores the version from just before the latest change: a new
\* snapshot always sorts last in .history (or .redo).
UndoTakesTheLatestSnapshot == ~outOfOrder

\* Every change that lands is announced as its author's, and none by someone
\* else is silently folded into a baseline (the editor never highlights it).
ChangesAnnouncedAsTheirAuthors == ~misattributed
NoChangeGoesUnannounced == ~unannounced

\* No change is lost: no snapshot is overwritten, and a chat turn that leaves
\* an unreadable script is put back to the readable script from before the turn.
NoSnapshotOverwritten == ~overwritten
RevertLeavesReadableScript == ~revertLeftBroken
RevertRestoresTheTurnsStart == ~revertTookOther

\* State constraint: a request that died does nothing more, so the check stops looking past it
\* (the model's own steps after setting `missing` are never explored).
NobodyDied == missing = ""
=============================================================================
