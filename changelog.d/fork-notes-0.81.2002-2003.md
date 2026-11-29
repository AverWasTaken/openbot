### Added

- "What's new" now shows after an update of this fork, with our own changes and the changes of each upstream release that the update brings.
- A setting to hide the "Completed routine" rows in chats: Settings › General › Conversations › "Hide routine runs in chats". It is off by default. Reports, failed runs and requests for attention still show.

### Changed

- In a channel, a sub-task row shows what the member does right now, not the assigned work. Point at the row to read the assignment.
- While a sub-task runs, the channel shows only its row, not a second working line for the same agent.

### Fixed

- A message that failed to send no longer holds back the messages you send after it. A message that is still on its way shows "Sending…" after two seconds.
- A channel message that reached the server no longer shows "Not sent" with a second copy below it.
