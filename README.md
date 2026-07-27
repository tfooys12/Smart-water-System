# Smart Water System — Software Build Guide (Windows, Day 1)

Follow these steps in exact order. Each step tells you exactly what to click or type. Total time: roughly 4-6 hours.

You do NOT need the physical ESP32 for today. We use a **simulator script** that pretends to be the ESP32 by sending fake readings over the internet, so you can build and test the entire software chain first, then plug in the real hardware later without changing any code.

---

## STEP 1 — Install Node.js (15 min)

1. Go to https://nodejs.org
2. Download the **LTS** version (the button on the left, not "Current")
3. Run the installer, click Next through all the defaults, finish.
4. Open **Command Prompt** (press Windows key, type `cmd`, press Enter).
5. Type this and press Enter to confirm it installed correctly:
   ```
   node -v
   npm -v
   ```
   You should see version numbers like `v20.11.0` and `10.2.4`. If you see "not recognized", restart your computer and try again (this fixes 90% of PATH issues).

## STEP 2 — Install a code editor (10 min)

1. Go to https://code.visualstudio.com
2. Download and install VS Code (all defaults are fine).
3. This is where you'll open and view all the project files below.

## STEP 3 — Get a free HiveMQ Cloud broker (20 min)

This is your MQTT "message post office" that the ESP32 (or simulator) and your backend both talk through.

1. Go to https://www.hivemq.com/mqtt-cloud-broker/ and click **Sign Up Free**.
2. Create an account, then click **Create Cluster** → choose the **Free** plan.
3. Once your cluster is created, click into it and go to **Access Management** → **Manage Credentials**.
4. Click **Add Credentials**, set a username and password you'll remember. Write these down.
5. Go to the **Overview** tab of your cluster and copy the **Cluster URL** (looks like `xxxxxxx.s1.eu.hivemq.cloud`) and note the **Port: 8883**.

You now have 3 values: **Cluster URL**, **username**, **password**. You'll paste these into two files below.

## STEP 4 — Unzip the project and open it in VS Code (5 min)

1. Unzip `smart-water-system.zip` (attached) somewhere easy to find, e.g. `C:\Users\YourName\smart-water-system`.
2. In VS Code: File → Open Folder → select that folder.
3. You'll see 4 folders: `backend`, `simulator`, `dashboard`, `node-red`.

## STEP 5 — Install backend dependencies (10 min)

1. In VS Code, open a terminal: Terminal menu → New Terminal.
2. Run:
   ```
   cd backend
   npm install
   ```
   This downloads Express (web server) and sqlite3 (database) — takes a minute or two.

## STEP 6 — Run the backend (5 min)

1. Still in the `backend` folder terminal, run:
   ```
   npm start
   ```
2. You should see:
   ```
   Seeded demo user_id=1 with a 50 litre quota (scaled down for today's testing).
   Backend running at http://localhost:3000
   ```
3. Leave this terminal running — don't close it. This is your live Node.js server.
4. Open a browser and go to `http://localhost:3000/api/usage/1` — you should see JSON like `{"totalUsed":0,"quota":50,"remaining":50}`. **If you see this, your backend works.**

## STEP 7 — Configure and run the ESP32 simulator (15 min)

1. Open `simulator/simulate-esp32.js` in VS Code.
2. Replace these 3 placeholder lines with your actual HiveMQ values from Step 3:
   ```
   host: 'YOUR_CLUSTER_URL.s1.eu.hivemq.cloud',
   username: 'YOUR_HIVEMQ_USERNAME',
   password: 'YOUR_HIVEMQ_PASSWORD'
   ```
3. Open a **second** terminal (Terminal → New Terminal — don't close the backend one) and run:
   ```
   cd simulator
   npm install mqtt
   node simulate-esp32.js
   ```
4. You should see `Simulated ESP32 connected to HiveMQ` followed by a new `Published: {...}` line every 5 seconds.

At this point, fake water usage is flowing into HiveMQ — but nothing is listening on the other end yet. That's Node-RED's job, next.

## STEP 8 — Install and run Node-RED (20 min)

1. Open a **third** terminal and run:
   ```
   npm install -g node-red
   ```
2. Once installed, run:
   ```
   node-red
   ```
3. It will print `Server now running at http://127.0.0.1:1880/`. Open that URL in your browser — this is the Node-RED visual editor.

## STEP 9 — Import the flow (10 min)

1. In the Node-RED editor (browser), click the hamburger menu (top right, three lines) → **Import**.
2. Click **select a file to import**, choose `node-red/flow.json` from the project folder.
3. Click **Import** — you'll see boxes and wires appear representing the flow we designed together (MQTT in → HTTP POST → debug, and the end-of-day cron → bill check → valve command).
4. Double-click the **HiveMQ Cloud** node (or the MQTT nodes) to edit it — enter your HiveMQ Cluster URL, port 8883, and check "Enable secure (SSL/TLS) connection". Do this for both the `house1/usage` (mqtt in) and `house1/valve/cmd` (mqtt out) nodes if they don't share one connection.
5. Click the red **Deploy** button (top right).

## STEP 10 — Watch it work end-to-end (10 min)

1. In Node-RED, open the **debug** panel (the bug icon on the right sidebar).
2. Watch your simulator terminal — every 5 seconds it publishes a reading.
3. Within a couple seconds, that same reading should appear in Node-RED's debug panel as a response from your backend (`{totalUsed: ..., quota: 50, ...}`).
4. Keep it running for about 2 minutes — since quota is set to 50 L and each tick adds up to ~3.5 L, you'll cross the quota and see `"billed": true` appear in the debug output. **That's your billing engine firing automatically.**

## STEP 11 — Open the dashboard (10 min)

1. Since browsers block plain HTML files from calling APIs sometimes, the easiest way is to serve it. In a **fourth** terminal:
   ```
   cd dashboard
   npx serve .
   ```
   (say yes if it asks to install `serve`)
2. It'll print a URL like `http://localhost:3000` — **note**: if this clashes with your backend's port 3000, it'll pick 3001 or similar instead; use whatever it prints.
3. Open that URL in your browser. You should see the usage bar climbing and, once quota is exceeded, a row appear in the Bills table.

## STEP 12 — Test the end-of-day valve closure (5 min)

Rather than waiting until 23:59, test it manually right now:

1. In Node-RED, find the **End of day (23:59)** inject node.
2. Click the small button on its left edge — this manually fires it right now instead of waiting for the scheduled time.
3. Watch your simulator terminal — since you have a Pending bill (from Step 10), you should see:
   ```
   Valve command received: CLOSE -> relay would cut supply now.
   ```
4. Go to `http://localhost:3000/api/bills/1` in your browser, find the bill, and note its `bill_id`. Then simulate paying it by visiting it with a POST request (use Postman, or temporarily add a button — ask me later if you want this added to the dashboard).
5. Fire the inject node again — this time, since the bill is paid, nothing gets published (check the `debug_paid` node instead).

---

## What you'll have completed by the end of today

- A working Node.js + Express + SQLite backend that tracks usage and auto-generates bills
- A live MQTT pipeline through HiveMQ Cloud
- A Node-RED flow doing the orchestration (real-time forwarding + daily cron check)
- A simple live dashboard
- A simulator standing in for the ESP32, which you can swap for the real device later by pointing the same MQTT topics from the ESP32 firmware instead of `simulate-esp32.js` — **no backend or Node-RED changes needed**.

## If something doesn't connect

- **"ECONNREFUSED" in Node-RED debug** → your backend (Step 6) isn't running. Check that terminal.
- **Simulator won't connect to HiveMQ** → double check host/username/password have no extra spaces, and that port is 8883 with TLS enabled.
- **Node-RED MQTT node shows a red dot** → click into it, re-check the broker connection settings (Step 9.4).
