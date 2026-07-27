// simulate-esp32.js
// Pretends to be the ESP32: publishes fake litre readings to HiveMQ every 5 seconds,
// and listens for the valve-close command just like the real device firmware will.
//
// Fill in your HiveMQ Cloud credentials below before running.

const mqtt = require('mqtt');

const options = {
  host: 'YOUR_CLUSTER_URL.s1.eu.hivemq.cloud', // from HiveMQ Cloud console
  port: 8883,
  protocol: 'mqtts',
  username: 'YOUR_HIVEMQ_USERNAME',
  password: 'YOUR_HIVEMQ_PASSWORD'
};

const client = mqtt.connect(options);

client.on('connect', () => {
  console.log('Simulated ESP32 connected to HiveMQ');
  client.subscribe('house1/valve/cmd');

  // Publish a random usage reading every 5 seconds
  setInterval(() => {
    const litres = (Math.random() * 3 + 0.5).toFixed(2); // 0.5 - 3.5 L per tick
    const payload = JSON.stringify({ device_id: 'ESP32_HOUSE1', user_id: 1, litres: parseFloat(litres) });
    client.publish('house1/usage', payload);
    console.log('Published:', payload);
  }, 5000);
});

client.on('message', (topic, message) => {
  if (topic === 'house1/valve/cmd') {
    const cmd = message.toString();
    console.log(`Valve command received: ${cmd} -> relay would ${cmd === 'CLOSE' ? 'cut' : 'restore'} supply now.`);
  }
});

client.on('error', (err) => console.error('MQTT error:', err.message));
