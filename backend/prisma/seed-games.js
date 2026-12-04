import { pathToFileURL } from 'node:url';
import { getPrismaClient, disconnectDatabase } from '../src/config/prisma.js';

export const GAME_QUESTIONS_SEED = [
  // Table Battle — FOODIE_CHALLENGE (Flagship category)
  {
    gameType: 'TABLE_BATTLE',
    category: 'FOODIE_CHALLENGE',
    difficulty: 'EASY',
    prompt: 'Which spice gives traditional Biryani its signature golden-yellow hue and floral aroma?',
    options: ['Turmeric', 'Saffron', 'Paprika', 'Cumin'],
    correctIndex: 1,
  },
  {
    gameType: 'TABLE_BATTLE',
    category: 'FOODIE_CHALLENGE',
    difficulty: 'EASY',
    prompt: 'What is the main dairy ingredient used to make authentic Paneer?',
    options: ['Cultured buttermilk', 'Curdled whole milk', 'Condensed cream', 'Skim whey'],
    correctIndex: 1,
  },
  {
    gameType: 'TABLE_BATTLE',
    category: 'FOODIE_CHALLENGE',
    difficulty: 'MEDIUM',
    prompt: 'In Italian cuisine, what does "al dente" literally mean when cooking pasta?',
    options: ['Soft and creamy', 'To the tooth', 'In olive oil', 'Slow simmered'],
    correctIndex: 1,
  },
  {
    gameType: 'TABLE_BATTLE',
    category: 'FOODIE_CHALLENGE',
    difficulty: 'MEDIUM',
    prompt: 'Which street food from Mumbai is famously known as the "Indian burger"?',
    options: ['Pav Bhaji', 'Vada Pav', 'Dabeli', 'Bhel Puri'],
    correctIndex: 1,
  },
  {
    gameType: 'TABLE_BATTLE',
    category: 'FOODIE_CHALLENGE',
    difficulty: 'MEDIUM',
    prompt: 'Which herb is traditionally used in classic Neapolitan Margherita pizza?',
    options: ['Rosemary', 'Oregano', 'Fresh Basil', 'Cilantro'],
    correctIndex: 2,
  },
  {
    gameType: 'TABLE_BATTLE',
    category: 'FOODIE_CHALLENGE',
    difficulty: 'HARD',
    prompt: 'What is the Scoville scale used to measure in food?',
    options: ['Acidity', 'Spiciness (capsaicin)', 'Sweetness (Brix)', 'Umami intensity'],
    correctIndex: 1,
  },
  {
    gameType: 'TABLE_BATTLE',
    category: 'FOODIE_CHALLENGE',
    difficulty: 'EASY',
    prompt: 'Which fermented batter is used to make crispy South Indian Masala Dosa?',
    options: ['Wheat and yeast', 'Rice and urad dal', 'Chickpea flour', 'Semolina and yogurt'],
    correctIndex: 1,
  },
  {
    gameType: 'TABLE_BATTLE',
    category: 'FOODIE_CHALLENGE',
    difficulty: 'MEDIUM',
    prompt: 'Which dessert consists of deep-fried milk solids soaked in rose-cardamom sugar syrup?',
    options: ['Rasmalai', 'Gulab Jamun', 'Jalebi', 'Kaju Katli'],
    correctIndex: 1,
  },
  {
    gameType: 'TABLE_BATTLE',
    category: 'FOODIE_CHALLENGE',
    difficulty: 'HARD',
    prompt: 'What is the Japanese term for the fifth basic taste, often described as savory depth?',
    options: ['Miso', 'Umami', 'Dashi', 'Koji'],
    correctIndex: 1,
  },
  {
    gameType: 'TABLE_BATTLE',
    category: 'FOODIE_CHALLENGE',
    difficulty: 'MEDIUM',
    prompt: 'Which nut is the primary base of classic green Genovese pesto?',
    options: ['Cashew', 'Pine nut', 'Walnut', 'Almond'],
    correctIndex: 1,
  },

  // Table Battle — GENERAL_KNOWLEDGE
  {
    gameType: 'TABLE_BATTLE',
    category: 'GENERAL_KNOWLEDGE',
    difficulty: 'EASY',
    prompt: 'Which planet in our solar system has the most prominent ring system?',
    options: ['Jupiter', 'Saturn', 'Uranus', 'Neptune'],
    correctIndex: 1,
  },
  {
    gameType: 'TABLE_BATTLE',
    category: 'GENERAL_KNOWLEDGE',
    difficulty: 'EASY',
    prompt: 'How many continents are there on Earth?',
    options: ['5', '6', '7', '8'],
    correctIndex: 2,
  },
  {
    gameType: 'TABLE_BATTLE',
    category: 'GENERAL_KNOWLEDGE',
    difficulty: 'MEDIUM',
    prompt: 'Which chemical element has the symbol "Au" on the periodic table?',
    options: ['Silver', 'Aluminum', 'Gold', 'Argon'],
    correctIndex: 2,
  },
  {
    gameType: 'TABLE_BATTLE',
    category: 'GENERAL_KNOWLEDGE',
    difficulty: 'MEDIUM',
    prompt: 'Which city is known as the "Pink City" of India?',
    options: ['Udaipur', 'Jaipur', 'Jodhpur', 'Bikaner'],
    correctIndex: 1,
  },
  {
    gameType: 'TABLE_BATTLE',
    category: 'GENERAL_KNOWLEDGE',
    difficulty: 'HARD',
    prompt: 'What is the smallest country in the world by land area?',
    options: ['Monaco', 'San Marino', 'Vatican City', 'Liechtenstein'],
    correctIndex: 2,
  },
  {
    gameType: 'TABLE_BATTLE',
    category: 'GENERAL_KNOWLEDGE',
    difficulty: 'EASY',
    prompt: 'Which ocean is the largest and deepest on Earth?',
    options: ['Atlantic Ocean', 'Indian Ocean', 'Pacific Ocean', 'Arctic Ocean'],
    correctIndex: 2,
  },

  // Table Battle — POP_CULTURE
  {
    gameType: 'TABLE_BATTLE',
    category: 'POP_CULTURE',
    difficulty: 'EASY',
    prompt: 'In the movie "3 Idiots", what is Rancho’s full real name?',
    options: ['Ranchoddas Shamaldas Chanchad', 'Phunsukh Wangdu', 'Farhan Qureshi', 'Raju Rastogi'],
    correctIndex: 1,
  },
  {
    gameType: 'TABLE_BATTLE',
    category: 'POP_CULTURE',
    difficulty: 'EASY',
    prompt: 'Which superhero team is led by Nick Fury in the Marvel Cinematic Universe?',
    options: ['X-Men', 'Justice League', 'The Avengers', 'Fantastic Four'],
    correctIndex: 2,
  },
  {
    gameType: 'TABLE_BATTLE',
    category: 'POP_CULTURE',
    difficulty: 'MEDIUM',
    prompt: 'Which South Korean series became Netflix’s most-watched show with the "Red Light, Green Light" game?',
    options: ['All of Us Are Dead', 'Squid Game', 'Alice in Borderland', 'Kingdom'],
    correctIndex: 1,
  },
  {
    gameType: 'TABLE_BATTLE',
    category: 'POP_CULTURE',
    difficulty: 'MEDIUM',
    prompt: 'Which animated Pixar film features a rat named Remy who dreams of becoming a Paris chef?',
    options: ['Luca', 'Ratatouille', 'Soul', 'Coco'],
    correctIndex: 1,
  },
  {
    gameType: 'TABLE_BATTLE',
    category: 'POP_CULTURE',
    difficulty: 'EASY',
    prompt: 'Which sport is featured in the IPL (Indian Premier League)?',
    options: ['Football', 'Kabaddi', 'Cricket', 'Badminton'],
    correctIndex: 2,
  },

  // Table Vibes — MOST_LIKELY_TO (targets = table players)
  {
    gameType: 'TABLE_VIBES',
    category: 'MOST_LIKELY_TO',
    difficulty: 'EASY',
    prompt: 'Who at this table is most likely to order the spiciest dish and pretend it is "not even spicy"?',
    options: null,
    correctIndex: null,
  },
  {
    gameType: 'TABLE_VIBES',
    category: 'MOST_LIKELY_TO',
    difficulty: 'EASY',
    prompt: 'Who at this table takes the longest to decide what to order from the menu?',
    options: null,
    correctIndex: null,
  },
  {
    gameType: 'TABLE_VIBES',
    category: 'MOST_LIKELY_TO',
    difficulty: 'EASY',
    prompt: 'Who is most likely to say "I am too full" and then still order dessert?',
    options: null,
    correctIndex: null,
  },
  {
    gameType: 'TABLE_VIBES',
    category: 'MOST_LIKELY_TO',
    difficulty: 'EASY',
    prompt: 'Who at this table always takes 10 food photos before letting anyone eat?',
    options: null,
    correctIndex: null,
  },
  {
    gameType: 'TABLE_VIBES',
    category: 'MOST_LIKELY_TO',
    difficulty: 'EASY',
    prompt: 'Who is most likely to steal a fry/bite off someone else’s plate when they think nobody is looking?',
    options: null,
    correctIndex: null,
  },

  // Table Vibes — DINING_CONFESSIONS (curated options or table vote)
  {
    gameType: 'TABLE_VIBES',
    category: 'DINING_CONFESSIONS',
    difficulty: 'EASY',
    prompt: 'What is the ultimate midnight snack when everyone is starving?',
    options: ['Maggi / Instant Noodles', 'Leftover Biryani', 'Cheesy Pizza', 'Ice Cream straight from the tub'],
    correctIndex: null,
  },
  {
    gameType: 'TABLE_VIBES',
    category: 'DINING_CONFESSIONS',
    difficulty: 'EASY',
    prompt: 'Hot take: Does pineapple belong on pizza?',
    options: ['Yes, sweet + savory forever', 'Absolutely not, keep it away', 'Only if there are jalapeños too'],
    correctIndex: null,
  },
  {
    gameType: 'TABLE_VIBES',
    category: 'DINING_CONFESSIONS',
    difficulty: 'EASY',
    prompt: 'Pick the non-negotiable table starter everyone has to agree on:',
    options: ['Paneer Tikka', 'Crispy Fries / Nachos', 'Garlic Bread', 'Chicken Lollipop / Wings'],
    correctIndex: null,
  },
];

export async function seedGameQuestions(prisma = getPrismaClient()) {
  const existingCount = await prisma.gameQuestion.count();
  if (existingCount > 0) {
    console.log(`Game questions already seeded (${existingCount} found).`);
    return { inserted: 0, total: existingCount };
  }

  const result = await prisma.gameQuestion.createMany({
    data: GAME_QUESTIONS_SEED,
  });

  console.log(`Seeded ${result.count} Dinerring Play questions.`);
  return { inserted: result.count, total: result.count };
}

if (process.argv[1] && import.meta.url.toLowerCase() === pathToFileURL(process.argv[1]).href.toLowerCase()) {
  seedGameQuestions()
    .catch((error) => {
      console.error('Game seed failed:', error.message);
      process.exitCode = 1;
    })
    .finally(async () => {
      await disconnectDatabase();
    });
}
