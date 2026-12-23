# QuickCric name and kit inventory for QC-05

**Owner review pending.** Before promotion, record the decision and supporting references for each use, including any items to replace. This file lists what ships with the frontend. It contains no permission records.

The bundle includes **2 leagues**, **15 teams**, **200 roster entries** (200 player IDs and 197 distinct name strings) and **6 grounds**. These are game rosters. Squad assignments and ratings can differ from current competition records.

## Where the names appear

- Check team selection, tournaments, match introductions, shirts, score overlays, captions, replays and saved scorecards. The [kit selector](../../frontend/src/game/kits.ts) can change the away strip when colours clash.
- The [commentary folder](../../frontend/public/commentary) contains 200 batting and 128 bowling MP3 files with player prefixes. Match the IDs below to `bat-<id>-0.mp3` and `bowl-<id>-0.mp3` and the [recording sheet](commentary-session.csv). [Device speech](../../frontend/src/game/audio.ts) also uses player names in Hindi and Punjabi.
- The counts come from local source files and filenames. Review the actual audio, captions, player appearances, artwork, screenshots, trailers and promotional copy separately.
- Check synced players and venues returned by `/api/players` and `/api/stadiums`, custom teams and any older saves separately. This inventory reads no database, account or live service.

## Repeated player names

An identical spelling can have separate game IDs. Check both entries when reviewing or replacing a name.

- Sameer Rizvi — CSK (`cs12`), DC (`dc8`)
- Vijaykumar Vyshak — RCB (`rc11`), PBKS (`pb12`)
- Shreyanka Patil — UPW (`uw13`), RCB-W (`bw11`)

## Teams and players

The first eleven players in each roster form its default Quick Match XI. The remaining players are also in the selection pool.

### IPL · 10 teams · 130 entries

| Team | Match display name | Abbreviation | Base kit colour | Entries |
|---|---|---|---|---:|
| Mumbai Indians | Mumbai Indians | MI | `#004BA0` | 13 |
| Chennai Super Kings | Chennai Super Kings | CSK | `#FFCB05` | 13 |
| Royal Challengers Bengaluru | Royal Challengers Bengaluru | RCB | `#EC1C24` | 13 |
| Kolkata Knight Riders | Kolkata Knight Riders | KKR | `#3A225D` | 13 |
| Sunrisers Hyderabad | Sunrisers Hyderabad | SRH | `#F26522` | 13 |
| Delhi Capitals | Delhi Capitals | DC | `#282968` | 13 |
| Punjab Kings | Punjab Kings | PBKS | `#ED1B24` | 13 |
| Rajasthan Royals | Rajasthan Royals | RR | `#EA1A85` | 13 |
| Gujarat Titans | Gujarat Titans | GT | `#1B2133` | 13 |
| Lucknow Super Giants | Lucknow Super Giants | LSG | `#00A5E4` | 13 |

#### Mumbai Indians (MI)

**Default XI** — Rohit Sharma (`mi1`), Suryakumar Yadav (`mi2`), Ishan Kishan (`mi3`), Tilak Varma (`mi4`), Hardik Pandya (`mi5`), Tim David (`mi6`), Naman Dhir (`mi7`), Jasprit Bumrah (`mi8`), Trent Boult (`mi9`), Piyush Chawla (`mi10`), Dewald Brevis (`mi11`).

**Other players** — Mohammad Nabi (`mi12`), Nehal Wadhera (`mi13`).

#### Chennai Super Kings (CSK)

**Default XI** — MS Dhoni (`cs1`), Ruturaj Gaikwad (`cs2`), Devon Conway (`cs3`), Shivam Dube (`cs4`), Ravindra Jadeja (`cs5`), Deepak Chahar (`cs6`), Matheesha Pathirana (`cs7`), Moeen Ali (`cs8`), Ajinkya Rahane (`cs9`), Rachin Ravindra (`cs10`), Maheesh Theekshana (`cs11`).

**Other players** — Sameer Rizvi (`cs12`), Shaik Rasheed (`cs13`).

#### Royal Challengers Bengaluru (RCB)

**Default XI** — Virat Kohli (`rc1`), Rajat Patidar (`rc2`), Cameron Green (`rc3`), Glenn Maxwell (`rc4`), Yash Dayal (`rc5`), Josh Hazlewood (`rc6`), Swapnil Singh (`rc7`), Dinesh Karthik (`rc8`), Mahipal Lomror (`rc9`), Karn Sharma (`rc10`), Vijaykumar Vyshak (`rc11`).

**Other players** — Suyash Prabhudessai (`rc12`), Anuj Rawat (`rc13`).

#### Kolkata Knight Riders (KKR)

**Default XI** — Shreyas Iyer (`kk1`), Sunil Narine (`kk2`), Andre Russell (`kk3`), Rinku Singh (`kk4`), Varun Chakravarthy (`kk5`), Venkatesh Iyer (`kk6`), Rahmanullah Gurbaz (`kk7`), Harshit Rana (`kk8`), Mitchell Starc (`kk9`), Ramandeep Singh (`kk10`), Manish Pandey (`kk11`).

**Other players** — Anukul Roy (`kk12`), Vaibhav Arora (`kk13`).

#### Sunrisers Hyderabad (SRH)

**Default XI** — Pat Cummins (`sh1`), Abhishek Sharma (`sh2`), Travis Head (`sh3`), Heinrich Klaasen (`sh4`), Nitish Kumar Reddy (`sh5`), T Natarajan (`sh6`), Bhuvneshwar Kumar (`sh7`), Rahul Tripathi (`sh8`), Washington Sundar (`sh9`), Mayank Markande (`sh10`), Abdul Samad (`sh11`).

**Other players** — Shahbaz Ahmed (`sh12`), Adam Zampa (`sh13`).

#### Delhi Capitals (DC)

**Default XI** — Axar Patel (`dc1`), Rishabh Pant (`dc2`), Tristan Stubbs (`dc3`), Kuldeep Yadav (`dc4`), Mitchell Marsh (`dc5`), Anrich Nortje (`dc6`), Khaleel Ahmed (`dc7`), Sameer Rizvi (`dc8`), Abishek Porel (`dc9`), Ishant Sharma (`dc10`), Vipraj Nigam (`dc11`).

**Other players** — Karun Nair (`dc12`), Mukesh Kumar (`dc13`).

#### Punjab Kings (PBKS)

**Default XI** — Shashank Singh (`pb1`), Sam Curran (`pb2`), Arshdeep Singh (`pb3`), Liam Livingstone (`pb4`), Rahul Chahar (`pb5`), Jitesh Sharma (`pb6`), Harpreet Brar (`pb7`), Kagiso Rabada (`pb8`), Prabhsimran Singh (`pb9`), Sikandar Raza (`pb10`), Nathan Ellis (`pb11`).

**Other players** — Vijaykumar Vyshak (`pb12`), Priyansh Arya (`pb13`).

#### Rajasthan Royals (RR)

**Default XI** — Sanju Samson (`rr1`), Yashasvi Jaiswal (`rr2`), Riyan Parag (`rr3`), Shimron Hetmyer (`rr4`), Sandeep Sharma (`rr5`), Yuzvendra Chahal (`rr6`), R Ashwin (`rr7`), Dhruv Jurel (`rr8`), Avesh Khan (`rr9`), Sanju Sharma (`rr10`), Nandre Burger (`rr11`).

**Other players** — Kunal Singh Rathore (`rr12`), Donovan Ferreira (`rr13`).

#### Gujarat Titans (GT)

**Default XI** — Shubman Gill (`gt1`), Sai Sudharsan (`gt2`), Rashid Khan (`gt3`), Mohammed Shami (`gt4`), David Miller (`gt5`), Vijay Shankar (`gt6`), Rahul Tewatia (`gt7`), Kane Williamson (`gt8`), Mohit Sharma (`gt9`), Umesh Yadav (`gt10`), Sandeep Warrier (`gt11`).

**Other players** — Gerald Coetzee (`gt12`), Shahrukh Khan (`gt13`).

#### Lucknow Super Giants (LSG)

**Default XI** — Nicholas Pooran (`ls1`), Marcus Stoinis (`ls2`), Mayank Yadav (`ls3`), Ravi Bishnoi (`ls4`), Ayush Badoni (`ls5`), Quinton de Kock (`ls6`), Krunal Pandya (`ls7`), Mohsin Khan (`ls8`), Deepak Hooda (`ls9`), Yash Thakur (`ls10`), Digvesh Rathi (`ls11`).

**Other players** — Aiden Markram (`ls12`), Akash Deep (`ls13`).

### WPL · 5 teams · 70 entries

| Team | Match display name | Abbreviation | Base kit colour | Entries |
|---|---|---|---|---:|
| Mumbai Indians | Mumbai Indians (WPL) | MI-W | `#004BA0` | 14 |
| Delhi Capitals | Delhi Capitals (WPL) | DC-W | `#282968` | 14 |
| UP Warriorz | UP Warriorz | UPW | `#7B2D8E` | 14 |
| Gujarat Giants | Gujarat Giants | GG-W | `#943E4E` | 14 |
| Royal Challengers Bengaluru | Royal Challengers Bengaluru (WPL) | RCB-W | `#EC1C24` | 14 |

#### Mumbai Indians (MI-W)

**Default XI** — Harmanpreet Kaur (`mw1`), Nat Sciver-Brunt (`mw2`), Hayley Matthews (`mw3`), Yastika Bhatia (`mw4`), Amelia Kerr (`mw5`), Pooja Vastrakar (`mw6`), Saika Ishaque (`mw7`), Amanjot Kaur (`mw8`), Sajeevan Sajana (`mw9`), Humairaa Kazi (`mw10`), Shabnim Ismail (`mw11`).

**Other players** — Nallavelli Sneha (`mw12`), Priyanka Bala (`mw13`), G Kamalini (`mw14`).

#### Delhi Capitals (DC-W)

**Default XI** — Meg Lanning (`dw1`), Shafali Verma (`dw2`), Jemimah Rodrigues (`dw3`), Marizanne Kapp (`dw4`), Alice Capsey (`dw5`), Radha Yadav (`dw6`), Shikha Pandey (`dw7`), Jess Jonassen (`dw8`), Taniya Bhatia (`dw9`), Arundhati Reddy (`dw10`), Minnu Mani (`dw11`).

**Other players** — Titas Sadhu (`dw12`), Sarah Bryce (`dw13`), Tara Norris (`dw14`).

#### UP Warriorz (UPW)

**Default XI** — Alyssa Healy (`uw1`), Deepti Sharma (`uw2`), Sophie Ecclestone (`uw3`), Grace Harris (`uw4`), Kiran Navgire (`uw5`), Simran Shaikh (`uw6`), Shweta Sehrawat (`uw7`), Anjali Sarvani (`uw8`), Saima Thakor (`uw9`), Parshavi Chopra (`uw10`), Vrinda Dinesh (`uw11`).

**Other players** — Rambha Devi (`uw12`), Shreyanka Patil (`uw13`), Kranti Goud (`uw14`).

#### Gujarat Giants (GG-W)

**Default XI** — Ashleigh Gardner (`gw1`), Beth Mooney (`gw2`), Sneh Rana (`gw3`), D Hemalatha (`gw4`), Phoebe Litchfield (`gw5`), Kashvee Gautam (`gw6`), Tanuja Kanwar (`gw7`), Harleen Deol (`gw8`), Meghna Singh (`gw9`), Bharti Fulmali (`gw10`), Monica Patel (`gw11`).

**Other players** — Mannat Kashyap (`gw12`), Georgia Wareham (`gw13`), Annabel Sutherland (`gw14`).

#### Royal Challengers Bengaluru (RCB-W)

**Default XI** — Smriti Mandhana (`bw1`), Ellyse Perry (`bw2`), Sophie Devine (`bw3`), Richa Ghosh (`bw4`), Renuka Singh Thakur (`bw5`), Asha Sobhana (`bw6`), Heather Knight (`bw7`), Kanika Ahuja (`bw8`), Komal Zanzad (`bw9`), Indrani Roy (`bw10`), Shreyanka Patil (`bw11`).

**Other players** — Sarah Glenn (`bw12`), Sophie Molineux (`bw13`), Ekta Bisht (`bw14`).

## Bundled grounds

| ID | Ground | City | Country |
|---|---|---|---|
| `s1` | Narendra Modi Stadium | Ahmedabad | India |
| `s2` | Melbourne Cricket Ground | Melbourne | Australia |
| `s3` | Lord's | London | England |
| `s4` | Eden Gardens | Kolkata | India |
| `s5` | Wankhede Stadium | Mumbai | India |
| `s6` | Newlands | Cape Town | South Africa |

## Reproduction

The [generator](../../frontend/tests/rights-inventory.cjs) reads the bundled [teams](../../frontend/src/data/teams.ts), [players](../../frontend/src/data/players.ts) and [grounds](../../frontend/src/data/stadiums.ts). Run from the repository root after changing the data. Keep review decisions separately because regeneration replaces this file.

```sh
cd frontend
node --import tsx tests/rights-inventory.cjs > ../docs/quickcric-audit/rights-inventory.md
```
