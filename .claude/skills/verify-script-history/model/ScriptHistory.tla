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
(* `lock` is ScriptHistory's per-video Semaphore (`alone`): remember,      *)
(* settle, change, notice, undo, redo and revert each hold it. The agent   *)
(* writes script.json through edit_script / write_script, under it too.   *)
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
  turnSnap = NoFile,   \* the snapshot the chat turn took when it started
  lock = "none";       \* who holds `alone(name)`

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

\* ScriptHistory.ts `rebase(name, yield* read(script))`: in remember and in restore. While a turn
\* is followed, what is not announced yet is first announced as Claude's; otherwise it is folded in.
\* Dropping your own change is fine; dropping someone else's means nobody shows it to you.
macro rebase(by) begin
  if following /\ hasBaseline /\ script.ok /\ baseline.ok /\ script # baseline then
    if \E p \in pending : p.by # "claude" then misattributed := TRUE end if;
  elsif following /\ hasBaseline /\ script.ok /\ script # baseline then
    \* editsBetween of a baseline that does not parse is []: nothing is published
    if \E p \in pending : p.by # "claude" then unannounced := TRUE end if;
  elsif (\E p \in pending : p.by # by) /\ script # baseline then
    unannounced := TRUE;
  end if;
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
  \* alone(name), then restore: (yield* snapshots(from)).at(-1); revert:
  \* snapshots(past).includes(snapshot); none is NothingToRestore. Only lock holders touch the
  \* folders, so taking the lock and listing are one step.
  await lock = "none";
  if only = NoFile /\ dirs[from] # {} then
    lock := self;
    last := Newest(dirs[from]);
  elsif only # NoFile /\ Exists(from, only) then
    lock := self;
    last := only;
  elsif only # NoFile /\ SameName(only, turnSnap) then
    \* revert: an undo took the turn's snapshot; turnStarts writes it back from memory
    lock := self;
    dirs[from] := dirs[from] \union {turnSnap};
    last := turnSnap;
  else
    \* NothingToRestore: the lock is taken and given back in the same step
    nothing[self] := TRUE;
    return;
  end if;
RestoreRebase:
  \* const before = yield* read(script); baselines.set(name, before); then push
  rebase(by);
  call push(to, label);
RestoreTake:
  \* pop: fs.rename(last, `${script}.restoring`), Effect.orDie
  made[self] := NoFile;
  if ~Exists(from, last) then
    missing := "restore takes a snapshot that is gone"; return;
  else
    last := FileIn(from, last);
    dirs[from] := {g \in dirs[from] : ~SameName(g, last)};
  end if;
RestoreLand:
  \* pop: fs.rename(`${script}.restoring`, script): lands whole
  write(last.text, by);
  if by = "claude" then
    \* AgentChat.end puts back "the old one": the script from before the turn
    if ~last.text.ok then revertLeftBroken := TRUE end if;
    if ~SameName(last, turnSnap) then revertTookOther := TRUE end if;
  end if;
RestoreRead:
  seen := Read;
RestoreAnnounce:
  announce(by, seen);
  lock := "none";
  return;
end procedure;

\* Editor.ts `saveScript`: history.change(remember, library.save, settle), all under the lock.
\* One at a time (SaveScript queue).
fair process saver = Saver
variables saves = 0, snap = NoFile, before = NoText, after = NoRead, kept = FALSE;
begin
SaveLoop:
  while saves < MaxSaves do
    \* change: alone(name), then remember: fs.remove(future, recursive, force), then push
    await lock = "none";
    lock := Saver;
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
    \* settle (compare): read(script), fs.exists(snapshot), read(snapshot); a snapshot that is
    \* gone is told from the baseline
    after := Read;
    kept := Exists("past", snap);
    before := IF kept THEN FileIn("past", snap).text ELSE baseline;
SaveAnnounce:
    announce("you", after);
SaveDrop:
    \* settle: an unchanged script drops its kept snapshot, fs.remove, Effect.orDie; change ends
    if before = after.text /\ kept then
      if ~Exists("past", snap) then
        missing := "settle of a save removes a snapshot that is gone";
      else
        dirs["past"] := {g \in dirs["past"] : ~SameName(g, snap)};
      end if;
    end if;
    snap := NoFile; before := NoText; after := NoRead; kept := FALSE;
    lock := "none";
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

\* AgentChat.ts: one chat turn. The agent writes script.json through the editor's MCP tools.
fair process agent = Agent
variables writes = 0, asnap = NoFile, abefore = NoText, aafter = NoRead, reverted = FALSE,
  akept = FALSE;
begin
TurnForget:
  \* remember: alone(name), fs.remove(future, recursive, force), then push
  await AgentTurns > 0 /\ lock = "none";
  lock := Agent;
  dirs["future"] := {};
  call push("past", "claude");
TurnRebase:
  \* remember returns, then Effect.forkScoped(history.follow(name, "claude"), startImmediately):
  \* follow puts Claude in `followers` before its first yield.
  asnap := made[Agent];
  turnSnap := made[Agent];
  made[Agent] := NoFile;
  rebase("claude");
  lock := "none";
  following := TRUE;
TurnWork:
  \* edit_script / write_script -> Editor.reviseScript -> history.change(name, "claude", rewrite):
  \* alone(name); `followers` names Claude, so no snapshot: the turn's remember took it.
  \* library.rewrite reads the text and writes the agent's text beside it, renamed over it. It
  \* refuses a text that does not decode; the model lets it through, so the revert stays checked.
  while writes < MaxAgentWrites do
    await lock = "none";
    lock := Agent;
    writes := writes + 1;
    either
      write([by |-> "claude", n |-> writes, ok |-> TRUE], "claude");
    or
      write([by |-> "claude", n |-> writes, ok |-> FALSE], "claude");
    end either;
TurnAnnounce:
    \* change: fs.remove(future), read(script), announce(name, "claude", …), gives the lock back
    dirs["future"] := {};
    announce("claude", Read);
    lock := "none";
  end while;
EndRead:
  \* end: history.settle(name, snapshot): alone(name), read(script), fs.exists(snapshot),
  \* read(snapshot). An owner's undo may have put the turn's snapshot back: told from the baseline.
  await lock = "none";
  lock := Agent;
  aafter := Read;
  akept := Exists("past", asnap);
  abefore := IF akept THEN FileIn("past", asnap).text ELSE baseline;
EndAnnounce:
  announce("claude", aafter);
EndDrop:
  if abefore = aafter.text /\ akept then
    if ~Exists("past", asnap) then
      missing := "settle at the end of a chat turn removes a snapshot that is gone";
    else
      dirs["past"] := {g \in dirs["past"] : ~SameName(g, asnap)};
    end if;
  end if;
  asnap := NoFile; abefore := NoText; aafter := NoRead; akept := FALSE;
  lock := "none";
EndCheck:
  \* states.read(name) fails with ScriptUnreadable: history.revert(name, snapshot, "claude")
  if ~script.ok then
    reverted := TRUE;
    call restore("past", "future", "redo", "claude", turnSnap);
  end if;
TurnDone:
  \* states.read after the revert; then the stream ends, its scope closes, the follow fiber stops
  \* history.revert found no snapshot (NothingToRestore): AgentChat takes it as put back already.
  \* Only a turn that is not the last one can get here.
  if reverted /\ nothing[Agent] /\ ~script.ok then revertLeftBroken := TRUE end if;
  following := FALSE;
  watcherWoken := FALSE;
end process;

\* ScriptHistory.ts `follow`: after a write to script.json (debounced), notice(name, "claude").
fair process watcher = Watcher
variables wseen = NoRead;
begin
WatchWake:
  \* notice: alone(name), read(script)
  await watcherWoken /\ lock = "none";
  lock := Watcher;
  watcherWoken := FALSE;
  wseen := Read;
WatchNotice:
  if following then announce("claude", wseen) end if;
  wseen := NoRead;
  lock := "none";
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
