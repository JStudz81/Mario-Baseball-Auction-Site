# Planning

Product backlog for the Mario Superstar Baseball auction site. Checked items are already in the app. Unchecked items are still open. For how the current system works, see [README.md](README.md) and [ARCHITECTURE.md](ARCHITECTURE.md).

## General

- [x] Drop down for league selection
- [x] Drop down for the different seasons
  - This will allow us to track the different seasons' results w/o pulling the info into the history tab
- Add a section for teams/manager to be able to import their team logo.
  - The logo should display on the different pages on the site

## Home Page

- [x] Track trades
  - This will not update the auction, but will update the roster page
- [x] Nice to have: Overview of different information like standings
- [x] Fix the register/login button

## Auction Draft

- [x] Display each baseball player
  - [x] Include stadiums for managers league
- [x] Budget displayed and decrements when bidding
- [x] Live page refresh after bids are made
- [x] Lock players when the bidding completes
- [x] Won auctions will auto populate in the manager's roster
- [x] Draft results
  - Players are moved to the roster
  - Store bidding information
- [x] Nice to have: Have a player on the block for bidding
  - Incorporate timer
  - Auto lock at the end of timer
  - Admin selects the player that will be bid on
  - Two players can not be bid on at the same time
- [x] Properly update the bidding dialog if somebody bids while its open
- [x] After a bid is placed, no other bid can be placed for 1 seconds, the timer resets back to 10 seconds if there are less than 10 seconds on the clock
- [x] Increase the base time to 2 minutes
- [ ] players need to be able to be traded for money during the draft

## Teams

- [x] Display teams
- [x] Manager teams need to display:
  - [x] Position
  - [x] Captain
  - [x] Stadium
- [x] Nice to have: Click in to see specific player's stats
- [ ] Clickable player profiles: Clicking a player opens their individual statistics and history.
- [ ] Team statistics: Display the team's combined batting and pitching statistics.
- [ ] Roster transaction history: Show all trades, additions, and removals for that team.
- [ ] Team history: Show previous seasons' records, playoff appearances, and championships.
- [ ] Team comparison: Compare two teams' rosters and statistical performance.

### Schedule

- [x] Display current week's scores and matches
- [ ] Review past and future games as well
- [ ] Have a drop down per week? Page will then display all games for that specific week
  - Would this pull in all leagues? Or just the league based on the main league drop down
- Team schedule: Allow users to click a team and see its entire season schedule.

### Standings

- [x] Record
- [x] Runs for
- [x] Runs against 
- [x] Run difference 
- [x] Nice to have: W and L streak
- [ ] Games back: Display how far each team is behind the division or league leader.
- [ ] Home and away records: Track performance based on where games are played.
- [ ] Playoff positioning: Visually distinguish teams currently in playoff positions.
- [ ] Clinching/elimination indicators: Show when a team has secured a playoff spot or been eliminated.
- [ ] Standings history: View how standings changed from week to week.

### Stats

- [x] Concatenation of all players' current stats
  - Season totals come from that league’s uploaded game stat sheets
- [x] Nice to have: Filter and sort by different values
- [ ] Advanced Analytics Area
- [ ] ability to compare two or more players

### Playoffs

- [x] Track current standing and have a bracket that can be interacted with to complete playoffs
  - This will need to track the scores of the game and display the different team logos
- Playoff team profiles: Clicking a team shows its playoff record and results.
- Playoff MVP: Allow the commissioner to designate a playoff MVP.

### History

- [ ] Nice to have: Handled more as a leaderboard since we will have the different years as a drop down
  - This can show information like top 10 batting averages from a season, most HR in a season
-     Season champions.
-    We can have different sections for best season leaders and all time leaders
-      We can also track different team and manager accomplishments 
- [ ] Regular-season standings winners.
- [ ] Playoff MVPs.
- [ ] Draft's most expensive player.

## Draft — suggested features (unreviewed)

These ideas have not been reviewed yet.

### Already on the plan

- [ ] Player detail page
  - Click a character from Teams, Roster, Auction, or Draft Results
  - Show patch notes, chemistry, stats, and which team currently holds them
- [ ] League stats page
  - Sortable/filterable table of every character’s season stats
  - Same numbers across leagues if they come from the same games
- [ ] Season history / leaderboard
  - Top batting averages, most HR, best pitching
  - Championships by year, using the season dropdown

### Auction night

- [x] Patch notes on auction cards
- [x] Outbid alerts
  - Toast or sound when someone takes a player you were holding
- [x] Draft TV view
  - Big-screen page with the nominated player, timer, high bid, and remaining budgets
- [x] Manager nomination order
  - Managers take turns putting players on the block instead of admin-only nominations
- [ ] Pause / extend timer
- [x] Max roster size
  - Block bids once a team has a full lineup plus bench
- [ ] Undo last bid
- [ ] Export draft results
  - CSV of winning bids

### After the draft

- [ ] Free agency / waivers
  - Undrafted characters become a pool
  - Managers can claim, drop, or swap with remaining budget
- [ ] Multi-player trades
  - Two-for-one or player-plus-player deals
  - Optional both-sides confirmation
- [ ] Lineup lock
  - Freeze batting order and field spots when a week’s games start
- [ ] Home stadium on the schedule
  - Main league already drafts stadiums; games could show which park is used

### Season play

- [x] Box scores
  - Character-level game stats (hits, HR, strikeouts) instead of only team scores
- [ ] Manager score reporting
  - One manager enters a score, the opponent confirms, then it posts
- [ ] Head-to-head records
- [ ] Consolation game
  - A 6th-place game for the team that misses the playoffs
- [ ] Playoff series
  - Best-of-3 instead of a single game

### League admin

- [ ] Create the next season in the UI
- [ ] Keeper rules
  - Carry a few players into the next auction at last year’s price plus a bump
- [ ] Commissioner tools
  - Edit team names, reassign a manager, promote another admin, adjust a budget
- [ ] Account recovery
  - Password change and reset
  - Team name edit after registration
- [ ] League chat or announcements

### Quality of life

- [ ] Filters on the auction board
  - Unsold only, stadiums only, characters with patches, characters still available
- [x] Embed the league Twitch channel
  - Games are played and broadcast on twitch.tv/ghost_and_co
- [ ] My matchup this week
  - Home highlights the signed-in manager’s game
- [ ] Mobile lineup editing
  - Tap-to-assign as a phone-friendly option for drag-and-drop
- [ ] Draft recap page
  - Most expensive player, biggest bargain, leftover budget by team
