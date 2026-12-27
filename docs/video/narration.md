# MK-1 walkthrough: narration script

**Title**

Hi, and welcome. This is MK-1, a private AI chat website built by Monish for friends and family. In the next few minutes, I'll show you what it does, how it was built, how it's deployed, and what we found when we checked its security.

**The home page**

This is the home page. It opens with a soft, animated sky, and a chat box right in the middle, so you can start straight away. Anyone can join with just a username and a password.

**How the pieces fit**

Here's how the pieces fit together. Your browser runs the website, built with React. Every message goes to a small Python server, built with FastAPI. That server holds the secret keys, saves chats in a database, and talks to NVIDIA's AI models. The keys never reach the browser, so nobody can copy them from the page.

**Answers that stream in**

Here's a real conversation. Answers stream in word by word, so you never stare at a blank screen. They're kept short on purpose, usually under a hundred and twenty words.

**See how it thinks**

Open the Thinking section, and you can see how the model reasoned its way to the answer. There's a Stop button if you change your mind, and every chat is saved in the sidebar, where you can rename or delete it.

**Pick a model**

The button in the chat box picks a model. There's one for everyday questions, one for coding, translation, AI images, and AI video. Video shows as not available yet, because NVIDIA hasn't opened it for this key. It switches on by itself the moment they do.

**Coding mode**

In Coding mode, you get working code first, then a short explanation. If NVIDIA's free queue is busy, MK-1 quietly asks a backup model as well, and whichever answers first wins.

**Diagrams inside answers**

Ask for a diagram, and you get a real flowchart, drawn right inside the answer. Code is highlighted, and tables and lists display neatly.

**Translation**

Translation uses NVIDIA's Riva model, covering English and 36 other languages, including Hindi. Testing taught us a few tricks. It translates one line at a time, so nothing gets dropped. And between two non-English languages, it goes through English, to keep the meaning. When we recorded this video, NVIDIA's translation service wasn't responding, so it's shown here as a summary.

**AI Image**

AI Image paints pictures from your words, using the FLUX model. You can also upload a photo and ask for a change. A vision model describes it, and FLUX draws the new version. When we recorded, NVIDIA's filter was blocking every picture for this key, even a simple apple, so this one is a summary too.

**Day and night themes**

There are two themes. A cloudy daylight sky, and a moonlit night sky. Settings also let people reduce motion, if animations bother them.

**Works on phones**

And the whole site works on a phone, with menus that never get cut off on small screens.

**Admin: People**

The owner has an admin area. The People page lists every account, how and when it joined, and when it was last used. From here, the owner can add someone, reset a password, turn an account off, or delete it along with its chats. The names you see here are sample data.

**Admin: sign-in history**

The admin page also records every sign-in attempt, right or wrong, with the device it came from. Each person gets fifty messages a day. And after ten wrong passwords, logins for that name pause for fifteen minutes.

**The models**

Now, the models. MK-1 was designed around NVIDIA Nemotron 3 Ultra, a huge mixture of experts model, with five hundred and fifty billion parameters, using about fifty five billion at a time. Recently, NVIDIA stopped serving Ultra to this account, and requests came back as not found. So we tested what the key can still reach, and moved chat and coding to Nemotron 3.5 Super, a hundred and twenty billion parameter model that can also see pictures. Riva handles translation, and FLUX makes the images.

**Built to be reliable**

Free AI models get busy, so reliability was built in. When a model is busy, MK-1 retries, and asks a backup at the same time. Image requests are asked again every twenty seconds, for up to three minutes. And answers are saved while they stream, so a server restart doesn't lose them.

**How we built it**

Here's how it was built. The website uses React, TypeScript, Vite, and Tailwind, with Three.js drawing the sky. The backend is Python and FastAPI, with SQLite for storage. Along the way, we made some choices. Answers were made shorter, from about a hundred and ninety words down to forty, and replies became twice as fast. An early coding model was removed, because it took up to ninety seconds per answer.

**How it's deployed**

Deployment is completely free. MK-1 runs around the clock on alwaysdata's free plan, so the owner's computer can stay off. Updating takes one double click. The deploy script builds the website, uploads everything over a secure connection, and waits until the new version is live. The database and uploaded pictures are never overwritten.

**What's already secure**

Next, security. Plenty is already done right. Passwords are salted and hashed, two hundred and forty thousand times over. Login cookies can't be read by scripts. Every chat and every picture is checked against its owner. Uploads are size limited, and checked to really be pictures. And the site sends standard safety headers.

**Vulnerabilities we found**

But we also found real issues, ranked by risk. Most important, the owner's phone number and email are built into the website's public code, so anyone can find them, without logging in. Second, Sign-up is fully open, so a stranger could make many accounts, and use up the NVIDIA credits. Third, anyone who knows the admin's username can lock the owner out, by typing ten wrong passwords. Smaller issues include usernames that can be discovered, a short minimum password, no content security policy, and login history that grows forever. Each one has a suggested fix in the security notes.

**The project, tidied up**

Finally, the project folder has been tidied up. Backend holds the server. Web holds the website. Deploy holds the upload script. Docs holds these notes, the screenshots, and this video. And legacy keeps the very first version, for reference.

**End**

That's MK-1. A fast, friendly, and free AI chat, built for the people who matter. Thanks for watching.
