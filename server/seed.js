require('dotenv').config();

const crypto = require('crypto');
const { connect, client, getDb, nextId } = require('./db');

const AUTHOR_NAMES = [
  'silent_soul',
  'midnight_thoughts',
  'lost_in_words',
  'hidden_feelings',
  'moonlit_mind',
  'just_a_stranger',
  'unknown_heart',
  'quiet_rain',
  'paper_lantern',
  'velvet_echo',
  'soft_horizon',
  'distant_star',
  'autumn_letters',
  'night_owl_diary',
  'glass_window',
  'fading_ember',
  'still_waters',
  'wandering_ink',
  'broken_compass',
  'warm_tea_cup',
  'blue_hour_soul',
  'empty_bench',
  'rainy_balcony',
  'gentle_ghost',
];

const CONFESSIONS = [
  // ❤️ Love (5)
  {
    key: 'love-01',
    category: 'love',
    author: 'moonlit_mind',
    hoursAgo: 5,
    likes: 150,
    weights: { love: 0.55, feel_you: 0.25, support: 0.15, heartbroken: 0.05 },
    body: 'Every evening at 7:15, my coworker waits by the elevator pretending to check his phone just so we can walk out to the bus stop together. Neither of us has ever mentioned it, and I do not know if he realizes I slow down while packing my bag on purpose.',
    comments: [
      {
        key: 'c1',
        author: 'warm_tea_cup',
        hoursAgo: 4,
        body: 'That is honestly one of the sweetest things I have read all week. Ask him if he wants to grab coffee before the bus sometime.',
        replies: [
          { key: 'r1', author: 'moonlit_mind', hoursAgo: 3, body: 'I might actually try that on Friday. My heart races just thinking about it.' },
        ],
      },
      {
        key: 'c2',
        author: 'silent_soul',
        hoursAgo: 2,
        body: 'He definitely does it on purpose too. Nobody checks their phone by an elevator for five minutes straight by accident.',
      },
    ],
  },
  {
    key: 'love-02',
    category: 'love',
    author: 'hidden_feelings',
    hoursAgo: 42,
    likes: 76,
    weights: { love: 0.45, feel_you: 0.35, support: 0.15, heartbroken: 0.05 },
    body: 'I still keep the crumpled movie ticket from our first hangout inside my phone case. To everyone else it looks like trash, but whenever I have a rough day at work I flip my phone over and remember how hard we laughed in that empty theater.',
    comments: [
      { key: 'c1', author: 'autumn_letters', hoursAgo: 38, body: 'Small keepsakes like that carry more warmth than any expensive gift.' },
      { key: 'c2', author: 'just_a_stranger', hoursAgo: 31, body: 'Are you two still together or just close? Either way, that memory sounds worth holding onto.' },
      {
        key: 'c3',
        author: 'hidden_feelings',
        hoursAgo: 27,
        body: 'Still together, three years next month. He has no idea I still have it.',
        replies: [
          { key: 'r1', author: 'blue_hour_soul', hoursAgo: 22, body: 'Show him on your anniversary. That would melt anyone.' },
        ],
      },
    ],
  },
  {
    key: 'love-03',
    category: 'love',
    author: 'paper_lantern',
    hoursAgo: 98,
    likes: 28,
    weights: { love: 0.5, support: 0.25, feel_you: 0.2, heartbroken: 0.05 },
    body: 'My partner talks in their sleep when they are stressed, and last night they muttered my name and reached across the bed to make sure I was still there. I stayed awake for an hour just holding their hand.',
    comments: [
      { key: 'c1', author: 'soft_horizon', hoursAgo: 90, body: 'Being someone’s safe place even when they are half asleep is a rare kind of love.' },
      { key: 'c2', author: 'quiet_rain', hoursAgo: 84, body: 'You both sound lucky to have each other.' },
    ],
  },
  {
    key: 'love-04',
    category: 'love',
    author: 'velvet_echo',
    hoursAgo: 185,
    likes: 45,
    weights: { love: 0.35, feel_you: 0.4, support: 0.15, heartbroken: 0.1 },
    body: 'I learned how to bake sourdough from scratch only because my crush mentioned once in passing that fresh bread reminded her of her grandmother’s house. Six months later I still have not told her why I suddenly bring loaves to study group.',
    comments: [
      { key: 'c1', author: 'night_owl_diary', hoursAgo: 170, body: 'Feeding someone homemade bread is peak unspoken romance.' },
      { key: 'c2', author: 'wandering_ink', hoursAgo: 162, body: 'She probably wonders why you are so dedicated to baking. Drop a small hint next time!' },
    ],
  },
  {
    key: 'love-05',
    category: 'love',
    author: 'distant_star',
    hoursAgo: 310,
    likes: 12,
    weights: { love: 0.6, feel_you: 0.25, support: 0.15, heartbroken: 0 },
    body: 'I fell in love with my best friend’s laugh two years ago and never said a word because I did not want to risk losing the friendship. Watching her be genuinely happy still feels worth the quiet ache.',
    comments: [
      { key: 'c1', author: 'unknown_heart', hoursAgo: 295, body: 'Loving someone quietly without expecting anything back takes a lot of maturity, even when it hurts.' },
      { key: 'c2', author: 'still_waters', hoursAgo: 280, body: 'I hope someday someone looks at you the exact same way.' },
    ],
  },

  // 🤫 Secret (5)
  {
    key: 'secret-01',
    category: 'secret',
    author: 'night_owl_diary',
    hoursAgo: 14,
    likes: 103,
    weights: { feel_you: 0.45, support: 0.35, love: 0.1, heartbroken: 0.1 },
    body: 'Everyone in my family thinks I am doing great in my first year of university. The truth is I sit in the library basement for two hours after class every day just trying not to cry because I feel completely out of place.',
    comments: [
      {
        key: 'c1',
        author: 'still_waters',
        hoursAgo: 12,
        body: 'The first year can feel unbelievably lonely even when you are surrounded by hundreds of people. You are not weak for struggling with the transition.',
        replies: [
          { key: 'r1', author: 'night_owl_diary', hoursAgo: 10, body: 'Thank you. Hearing that from someone makes it feel a little less heavy tonight.' },
        ],
      },
      { key: 'c2', author: 'just_a_stranger', hoursAgo: 9, body: 'Almost everyone is faking confidence in first year. Give yourself time to find your people.' },
      { key: 'c3', author: 'warm_tea_cup', hoursAgo: 6, body: 'If your campus has a quiet student lounge or counseling drop-in, please try going once. You do not have to carry it alone.' },
    ],
  },
  {
    key: 'secret-02',
    category: 'secret',
    author: 'glass_window',
    hoursAgo: 64,
    likes: 64,
    weights: { feel_you: 0.4, support: 0.4, love: 0.15, heartbroken: 0.05 },
    body: 'I secretly pay for my younger sister’s art supplies by telling my parents the store had a clearance sale. They think painting is a waste of time, so I slip the real receipts into my trash before going home.',
    comments: [
      { key: 'c1', author: 'paper_lantern', hoursAgo: 59, body: 'You are protecting her spark. She is going to remember your quiet support for the rest of her life.' },
      { key: 'c2', author: 'moonlit_mind', hoursAgo: 50, body: 'As someone whose sibling never backed me up, this genuinely made me tear up.' },
    ],
  },
  {
    key: 'secret-03',
    category: 'secret',
    author: 'midnight_thoughts',
    hoursAgo: 140,
    likes: 34,
    weights: { feel_you: 0.5, support: 0.3, love: 0.1, heartbroken: 0.1 },
    body: 'I turned down a higher-paying job in another city and told everyone the offer fell through. I could not bring myself to leave my aging dog behind when my parents are too busy to walk him properly.',
    comments: [
      { key: 'c1', author: 'gentle_ghost', hoursAgo: 132, body: 'Money comes back, time with them does not. You made a compassionate choice.' },
      { key: 'c2', author: 'rainy_balcony', hoursAgo: 120, body: 'Your dog has no idea why you stayed, only that you are still there. That matters.' },
    ],
  },
  {
    key: 'secret-04',
    category: 'secret',
    author: 'wandering_ink',
    hoursAgo: 230,
    likes: 19,
    weights: { feel_you: 0.45, support: 0.35, love: 0.1, heartbroken: 0.1 },
    body: 'I have a second journal hidden under my mattress where I write letters to the version of myself from five years ago. Whenever I feel lost, reading how far I have come is the only thing that calms me down.',
    comments: [
      { key: 'c1', author: 'lost_in_words', hoursAgo: 215, body: 'That is actually a really grounding habit. Sometimes only our past self knows how much effort it took to get here.' },
    ],
  },
  {
    key: 'secret-05',
    category: 'secret',
    author: 'empty_bench',
    hoursAgo: 420,
    likes: 41,
    weights: { feel_you: 0.45, support: 0.35, heartbroken: 0.15, love: 0.05 },
    body: 'I tell my friends I am busy on weekends so I do not have to admit I cannot afford the restaurants they always pick. Eating instant noodles at home feels less embarrassing than declining at the table.',
    comments: [
      { key: 'c1', author: 'blue_hour_soul', hoursAgo: 400, body: 'Financial pressure is so isolating when friends are in a different bracket. Suggesting a park hangout or movie night at home might surprise you.' },
      { key: 'c2', author: 'silent_soul', hoursAgo: 390, body: 'Been there for two years straight. Real friends will happily switch to cheap coffee or a walk if you tell them.' },
    ],
  },

  // 💔 Heartbreak (5)
  {
    key: 'heartbreak-01',
    category: 'heartbreak',
    author: 'unknown_heart',
    hoursAgo: 20,
    likes: 124,
    weights: { heartbroken: 0.55, feel_you: 0.3, support: 0.15, love: 0 },
    body: 'I\'ve been pretending to be happy for so long that I\'ve forgotten what happiness actually feels like. After the breakup, I still laugh at jokes with my friends and go to work on time, yet the second I close my front door the silence feels crushing.',
    comments: [
      { key: 'c1', author: 'silent_soul', hoursAgo: 18, body: 'Sometimes the strongest people are the ones silently fighting their own battles.' },
      { key: 'c2', author: 'warm_tea_cup', hoursAgo: 15, body: 'I hope things get better for you. You deserve peace.' },
      {
        key: 'c3',
        author: 'still_waters',
        hoursAgo: 11,
        body: 'I know this feeling, and it can be exhausting.',
        replies: [
          { key: 'r1', author: 'unknown_heart', hoursAgo: 8, body: 'It really is. Thank you for reminding me I am not invisible.' },
        ],
      },
    ],
  },
  {
    key: 'heartbreak-02',
    category: 'heartbreak',
    author: 'rainy_balcony',
    hoursAgo: 74,
    likes: 89,
    weights: { heartbroken: 0.5, feel_you: 0.3, support: 0.2, love: 0 },
    body: 'The worst part of losing someone who is still alive is catching yourself saving memes or photos to send them, and then remembering you are not in each other’s lives anymore.',
    comments: [
      { key: 'c1', author: 'broken_compass', hoursAgo: 70, body: 'Muscle memory of loving someone takes way longer to fade than the relationship itself.' },
      { key: 'c2', author: 'fading_ember', hoursAgo: 62, body: 'I still reach for my phone every time something funny happens on my commute. It slowly gets easier, I promise.' },
    ],
  },
  {
    key: 'heartbreak-03',
    category: 'heartbreak',
    author: 'fading_ember',
    hoursAgo: 155,
    likes: 52,
    weights: { heartbroken: 0.45, support: 0.3, feel_you: 0.25, love: 0 },
    body: 'We ended things gently because we wanted different futures, and somehow that hurts worse than a fight. There is nobody to be angry at, just two people who still care about each other walking in opposite directions.',
    comments: [
      { key: 'c1', author: 'autumn_letters', hoursAgo: 148, body: 'No-fault breakups leave no closure to lean on. Be patient with yourself.' },
      { key: 'c2', author: 'soft_horizon', hoursAgo: 136, body: 'Choosing not to force a life that would make one of you miserable is painful, but it is real respect.' },
    ],
  },
  {
    key: 'heartbreak-04',
    category: 'heartbreak',
    author: 'blue_hour_soul',
    hoursAgo: 260,
    likes: 23,
    weights: { heartbroken: 0.55, feel_you: 0.25, support: 0.2, love: 0 },
    body: 'I deleted every photo, archived every chat, and muted every mutual friend, yet one song playing in a grocery store today undone six months of trying to move on.',
    comments: [
      { key: 'c1', author: 'just_a_stranger', hoursAgo: 245, body: 'Healing is not linear. One bad afternoon in a store does not erase the six months of strength you already built.' },
    ],
  },
  {
    key: 'heartbreak-05',
    category: 'heartbreak',
    author: 'broken_compass',
    hoursAgo: 510,
    likes: 17,
    weights: { heartbroken: 0.5, feel_you: 0.3, support: 0.2, love: 0 },
    body: 'I begged someone to stay when I already knew they had checked out months earlier. Looking back, I was not fighting for them—I was terrified of starting over alone.',
    comments: [
      { key: 'c1', author: 'hidden_feelings', hoursAgo: 495, body: 'Realizing that takes a lot of honesty. Starting over is scary, but staying where you are unwanted is much heavier.' },
      { key: 'c2', author: 'midnight_thoughts', hoursAgo: 480, body: 'I needed to read this today. Thank you for putting it into words.' },
    ],
  },

  // 📖 Life Story (5)
  {
    key: 'life-01',
    category: 'life_story',
    author: 'still_waters',
    hoursAgo: 28,
    likes: 112,
    weights: { support: 0.45, love: 0.3, feel_you: 0.25, heartbroken: 0 },
    body: 'At 29, after failing two different career paths and feeling like the family disappointment, I finally started night classes to become an electrician. Yesterday I wired my first panel without help and sat in my car crying happy tears.',
    comments: [
      {
        key: 'c1',
        author: 'warm_tea_cup',
        hoursAgo: 24,
        body: 'Congratulations! There is no single timeline for figuring out your life, and trades are something to be genuinely proud of.',
        replies: [
          { key: 'r1', author: 'still_waters', hoursAgo: 20, body: 'Thank you so much. It feels good to finally build something with my own hands.' },
        ],
      },
      { key: 'c2', author: 'just_a_stranger', hoursAgo: 19, body: '29 is still so young. Proud of you for not giving up on yourself.' },
      { key: 'c3', author: 'paper_lantern', hoursAgo: 14, body: 'This gave me a huge boost of motivation today.' },
    ],
  },
  {
    key: 'life-02',
    category: 'life_story',
    author: 'autumn_letters',
    hoursAgo: 88,
    likes: 68,
    weights: { love: 0.4, feel_you: 0.35, support: 0.2, heartbroken: 0.05 },
    body: 'My dad never knew how to say "I am proud of you" out loud, but whenever I visit home he wakes up at 6 a.m. to wash my car and pack fresh fruit in a bag for my drive back. It took me until my twenties to realize that was his language.',
    comments: [
      { key: 'c1', author: 'glass_window', hoursAgo: 80, body: 'Cut fruit and a clean windshield are universal dad love.' },
      { key: 'c2', author: 'silent_soul', hoursAgo: 72, body: 'My father does the exact same thing with checking my tire pressure before I leave. Took me years to see it too.' },
    ],
  },
  {
    key: 'life-03',
    category: 'life_story',
    author: 'soft_horizon',
    hoursAgo: 170,
    likes: 37,
    weights: { support: 0.45, feel_you: 0.35, love: 0.2, heartbroken: 0 },
    body: 'Moving to a new country alone with two suitcases taught me how resilient I actually am. My first week I got lost on the subway and cried over a cold sandwich, and now two years later I am the person helping lost newcomers find their platform.',
    comments: [
      { key: 'c1', author: 'wandering_ink', hoursAgo: 160, body: 'Full circle moment. Becoming the person you once needed is the best kind of growth.' },
      { key: 'c2', author: 'moonlit_mind', hoursAgo: 150, body: 'Respect to anyone starting from zero in a new place.' },
    ],
  },
  {
    key: 'life-04',
    category: 'life_story',
    author: 'lost_in_words',
    hoursAgo: 290,
    likes: 21,
    weights: { feel_you: 0.45, support: 0.35, love: 0.15, heartbroken: 0.05 },
    body: 'I spent my entire teenage years taking care of my younger siblings while my mom worked double shifts. I do not resent them at all, I just sometimes grieve the carefree childhood I never really got to have.',
    comments: [
      { key: 'c1', author: 'empty_bench', hoursAgo: 275, body: 'You can love your family deeply and still mourn the childhood you missed. Both feelings can exist together.' },
      { key: 'c2', author: 'gentle_ghost', hoursAgo: 268, body: 'Give yourself permission to do silly, carefree things now as an adult. You earned it.' },
    ],
  },
  {
    key: 'life-05',
    category: 'life_story',
    author: 'quiet_rain',
    hoursAgo: 460,
    likes: 9,
    weights: { support: 0.5, love: 0.3, feel_you: 0.2, heartbroken: 0 },
    body: 'Today marks one full year since I stopped checking my ex-company’s job page and comparing myself to former classmates. Peace really starts the moment you stop running someone else’s race.',
    comments: [
      { key: 'c1', author: 'soft_horizon', hoursAgo: 440, body: 'Happy one year of peace! Comparison steals so much joy.' },
    ],
  },

  // 🫂 Friendship (5)
  {
    key: 'friend-01',
    category: 'friendship',
    author: 'just_a_stranger',
    hoursAgo: 34,
    likes: 94,
    weights: { feel_you: 0.45, support: 0.3, heartbroken: 0.2, love: 0.05 },
    body: 'I am always the friend people call at midnight when their life is falling apart, yet when I finally had a bad week and texted the group chat, nobody replied for two days. I do not think I have ever felt lonelier in a room full of friends.',
    comments: [
      {
        key: 'c1',
        author: 'blue_hour_soul',
        hoursAgo: 30,
        body: 'Being the dependable listener often makes people assume you never need anyone to check on you. Tell one person directly that you are struggling—see who shows up.',
        replies: [
          { key: 'r1', author: 'just_a_stranger', hoursAgo: 25, body: 'I will try reaching out to one of them individually tonight instead of the group chat.' },
        ],
      },
      { key: 'c2', author: 'unknown_heart', hoursAgo: 22, body: 'I felt this in my chest. You deserve to be cared for the same way you care for others.' },
      { key: 'c3', author: 'quiet_rain', hoursAgo: 17, body: 'Sending you a virtual hug. Group chats are terrible when someone actually needs real support.' },
    ],
  },
  {
    key: 'friend-02',
    category: 'friendship',
    author: 'warm_tea_cup',
    hoursAgo: 112,
    likes: 58,
    weights: { love: 0.55, support: 0.25, feel_you: 0.2, heartbroken: 0 },
    body: 'My best friend and I live four time zones apart and only talk once every few weeks, but whenever we call, it feels like zero days have passed. Yesterday she mailed me a box of tea just because I mentioned having a cold.',
    comments: [
      { key: 'c1', author: 'paper_lantern', hoursAgo: 105, body: 'Low-maintenance, high-trust friendships are rare gold.' },
      { key: 'c2', author: 'autumn_letters', hoursAgo: 96, body: 'Hold onto her forever. That is a true friend.' },
    ],
  },
  {
    key: 'friend-03',
    category: 'friendship',
    author: 'gentle_ghost',
    hoursAgo: 198,
    likes: 31,
    weights: { heartbroken: 0.4, feel_you: 0.4, support: 0.2, love: 0 },
    body: 'Outgrowing a childhood friend nobody warns you about is realizing you still wish them well, you just cannot stand the person you become whenever you are around them.',
    comments: [
      { key: 'c1', author: 'broken_compass', hoursAgo: 189, body: 'History is not a contract to stay miserable. Stepping back with kindness is okay.' },
      { key: 'c2', author: 'midnight_thoughts', hoursAgo: 180, body: 'Took me until 26 to learn this lesson.' },
    ],
  },
  {
    key: 'friend-04',
    category: 'friendship',
    author: 'silent_soul',
    hoursAgo: 340,
    likes: 15,
    weights: { feel_you: 0.5, support: 0.3, love: 0.15, heartbroken: 0.05 },
    body: 'I still feel guilty about drifting away from my college roommate after graduation. Nothing bad happened—life just got loud, and one missed phone call turned into three years of silence.',
    comments: [
      { key: 'c1', author: 'velvet_echo', hoursAgo: 330, body: 'Send a quick "Hey, saw something that reminded me of you, hope you are doing well." Most people are waiting for the same excuse to reconnect.' },
    ],
  },
  {
    key: 'friend-05',
    category: 'friendship',
    author: 'lost_in_words',
    hoursAgo: 560,
    likes: 43,
    weights: { support: 0.45, feel_you: 0.35, love: 0.2, heartbroken: 0 },
    body: 'Making friends in your mid-twenties feels awkward until someone admits they also hate small talk and just wants to sit in a quiet cafe reading books together.',
    comments: [
      { key: 'c1', author: 'glass_window', hoursAgo: 540, body: 'Parallel play for adults is undefeated.' },
      { key: 'c2', author: 'rainy_balcony', hoursAgo: 525, body: 'Honestly my dream weekend plan.' },
    ],
  },

  // 💭 Regret (5)
  {
    key: 'regret-01',
    category: 'regret',
    author: 'fading_ember',
    hoursAgo: 48,
    likes: 138,
    weights: { heartbroken: 0.45, feel_you: 0.35, support: 0.2, love: 0 },
    body: 'My grandmother called me three times the week before she passed, and I let it go to voicemail because I was busy playing games and told myself I would call her back on Sunday. Sunday never came, and that voicemail is still saved on my phone.',
    comments: [
      {
        key: 'c1',
        author: 'still_waters',
        hoursAgo: 44,
        body: 'Please do not let one busy week define how much she knew you loved her. Grandparents understand how hectic young life gets.',
        replies: [
          { key: 'r1', author: 'fading_ember', hoursAgo: 39, body: 'I try to remind myself of that, it just stings whenever I see her contact name.' },
        ],
      },
      { key: 'c2', author: 'warm_tea_cup', hoursAgo: 36, body: 'Calling my grandma right after reading this. Thank you for the reminder.' },
      { key: 'c3', author: 'autumn_letters', hoursAgo: 29, body: 'Be gentle with yourself. You did not know it was the last week.' },
    ],
  },
  {
    key: 'regret-02',
    category: 'regret',
    author: 'empty_bench',
    hoursAgo: 125,
    likes: 71,
    weights: { feel_you: 0.45, support: 0.35, heartbroken: 0.2, love: 0 },
    body: 'I stayed silent when a new kid in high school was being mocked in front of the whole class because I was scared they would turn on me next. Ten years later I still remember his face and wish I had had the spine to sit next to him.',
    comments: [
      { key: 'c1', author: 'just_a_stranger', hoursAgo: 118, body: 'The fact that you still care ten years later shows you grew into a better person than you were back then.' },
      { key: 'c2', author: 'silent_soul', hoursAgo: 110, body: 'Most teenagers freeze in that moment. Use that memory to speak up for someone now when it counts.' },
    ],
  },
  {
    key: 'regret-03',
    category: 'regret',
    author: 'broken_compass',
    hoursAgo: 215,
    likes: 39,
    weights: { feel_you: 0.4, support: 0.4, heartbroken: 0.2, love: 0 },
    body: 'I spent four years studying a degree I hated just to satisfy expectations, and now I am terrified to admit I want to start over in something creative.',
    comments: [
      { key: 'c1', author: 'wandering_ink', hoursAgo: 204, body: 'Sunk cost is a trap. Four years is nothing compared to spending the next forty doing something that drains you.' },
      { key: 'c2', author: 'soft_horizon', hoursAgo: 192, body: 'Start small on evenings and weekends if you have to, just do not bury what makes you feel alive.' },
    ],
  },
  {
    key: 'regret-04',
    category: 'regret',
    author: 'midnight_thoughts',
    hoursAgo: 375,
    likes: 26,
    weights: { heartbroken: 0.4, feel_you: 0.35, support: 0.25, love: 0 },
    body: 'I walked away from a fight with my brother over something trivial, and my pride kept me from apologizing for two whole years. When we finally talked again, we both realized we had wasted time we could never get back.',
    comments: [
      { key: 'c1', author: 'glass_window', hoursAgo: 360, body: 'Glad you both found your way back to each other. Better two years late than never.' },
    ],
  },
  {
    key: 'regret-05',
    category: 'regret',
    author: 'blue_hour_soul',
    hoursAgo: 620,
    likes: 14,
    weights: { feel_you: 0.45, support: 0.4, heartbroken: 0.15, love: 0 },
    body: 'I never told my favorite high school teacher how much her encouragement meant to me when I was ready to drop out. I went back to visit last month and learned she had retired and moved away.',
    comments: [
      { key: 'c1', author: 'paper_lantern', hoursAgo: 600, body: 'Maybe the school office can pass along a thank-you card or email. Teachers live for notes like that.' },
      { key: 'c2', author: 'hidden_feelings', hoursAgo: 585, body: 'Paying that encouragement forward to someone younger is another way to honor her.' },
    ],
  },
];

function pickReactionType(weights, index, total) {
  const ratio = index / Math.max(1, total);
  let acc = 0;
  for (const [type, weight] of Object.entries(weights)) {
    acc += weight;
    if (ratio < acc) return type;
  }
  return 'support';
}

async function ensureDemoSession(db, seedKey, displayName, createdAt) {
  const existing = await db.collection('sessions').findOne({ seedKey });
  if (existing) return existing.id;
  const id = await nextId('sessions');
  const tokenHash = crypto.createHash('sha256').update(`seed:${seedKey}`).digest('hex');
  await db.collection('sessions').insertOne({
    id,
    tokenHash,
    displayName,
    createdAt,
    isSeed: true,
    seedKey,
  });
  return id;
}

async function clearSeedData() {
  const db = getDb();
  const [reactions, comments, confessions, sessions] = await Promise.all([
    db.collection('reactions').deleteMany({ isSeed: true }),
    db.collection('comments').deleteMany({ isSeed: true }),
    db.collection('confessions').deleteMany({ isSeed: true }),
    db.collection('sessions').deleteMany({ isSeed: true }),
  ]);
  console.log(
    `Cleared demo data: ${confessions.deletedCount} confessions, ${comments.deletedCount} comments, `
    + `${reactions.deletedCount} reactions, ${sessions.deletedCount} demo sessions.`,
  );
}

async function runSeed() {
  const db = getDb();
  const baseTime = Date.now();

  const authorIds = new Map();
  for (const name of AUTHOR_NAMES) {
    const id = await ensureDemoSession(db, `author:${name}`, name, baseTime - 45 * 24 * 3600e3);
    authorIds.set(name, id);
  }

  const maxLikes = Math.max(...CONFESSIONS.map((c) => c.likes));
  const reactorIds = [];
  for (let i = 1; i <= maxLikes; i++) {
    const name = `reader_${String(i).padStart(3, '0')}`;
    const id = await ensureDemoSession(db, `reactor:${i}`, name, baseTime - 40 * 24 * 3600e3);
    reactorIds.push(id);
  }

  let createdConfessions = 0;
  let createdComments = 0;
  let createdReactions = 0;

  for (const item of CONFESSIONS) {
    const confessionSeedKey = `confession:${item.key}`;
    const confessionCreatedAt = baseTime - item.hoursAgo * 3600e3;
    let confession = await db.collection('confessions').findOne({ seedKey: confessionSeedKey });

    if (!confession) {
      const id = await nextId('confessions');
      confession = {
        id,
        sessionId: authorIds.get(item.author),
        category: item.category,
        body: item.body,
        createdAt: confessionCreatedAt,
        editedAt: null,
        status: 'visible',
        isSeed: true,
        seedKey: confessionSeedKey,
      };
      await db.collection('confessions').insertOne(confession);
      createdConfessions++;
    }

    const reactionOps = [];
    for (let i = 0; i < item.likes; i++) {
      const reactionSeedKey = `reaction:${item.key}:${i + 1}`;
      const reactorId = reactorIds[i];
      const type = pickReactionType(item.weights, i, item.likes);
      reactionOps.push({
        updateOne: {
          filter: { confessionId: confession.id, sessionId: reactorId },
          update: {
            $setOnInsert: {
              confessionId: confession.id,
              sessionId: reactorId,
              type,
              createdAt: confessionCreatedAt + (i + 1) * 60e3,
              isSeed: true,
              seedKey: reactionSeedKey,
            },
          },
          upsert: true,
        },
      });
    }
    if (reactionOps.length) {
      const res = await db.collection('reactions').bulkWrite(reactionOps, { ordered: false });
      createdReactions += res.upsertedCount || 0;
    }

    for (const c of item.comments || []) {
      const commentSeedKey = `comment:${item.key}:${c.key}`;
      let parentComment = await db.collection('comments').findOne({ seedKey: commentSeedKey });
      if (!parentComment) {
        const id = await nextId('comments');
        parentComment = {
          id,
          confessionId: confession.id,
          sessionId: authorIds.get(c.author),
          parentId: null,
          body: c.body,
          createdAt: baseTime - c.hoursAgo * 3600e3,
          status: 'visible',
          isSeed: true,
          seedKey: commentSeedKey,
        };
        await db.collection('comments').insertOne(parentComment);
        createdComments++;
      }

      for (const r of c.replies || []) {
        const replySeedKey = `comment:${item.key}:${c.key}:${r.key}`;
        const existingReply = await db.collection('comments').findOne({ seedKey: replySeedKey });
        if (!existingReply) {
          const id = await nextId('comments');
          await db.collection('comments').insertOne({
            id,
            confessionId: confession.id,
            sessionId: authorIds.get(r.author),
            parentId: parentComment.id,
            body: r.body,
            createdAt: baseTime - r.hoursAgo * 3600e3,
            status: 'visible',
            isSeed: true,
            seedKey: replySeedKey,
          });
          createdComments++;
        }
      }
    }
  }

  console.log(
    `Seed complete: +${createdConfessions} confessions, +${createdComments} comments/replies, `
    + `+${createdReactions} reactions (${CONFESSIONS.length} total demo confessions).`,
  );
}

(async () => {
  try {
    await connect();
    if (process.argv.includes('--clear')) {
      await clearSeedData();
    } else {
      await runSeed();
    }
  } catch (error) {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  } finally {
    await client.close();
  }
})();
