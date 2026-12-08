# Words and sentence length are worked out in several places

The editor, the server and the command line each count the words of a sentence and guess how many seconds it takes to say before there's a voice. The same small rule is copied in many places, and the list of scene types that have one sentence per step is repeated too.

If we change the speaking pace or add a new stepped scene type, we'd have to find every copy, and the word counter in the form could quietly disagree with the check. Please make one shared place for these and use it everywhere. Nothing a user sees should change: same counts, same lengths on the timeline, same check messages.
