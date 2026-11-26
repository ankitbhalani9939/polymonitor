const { executeLiveSell } = require('./src/lib/live');
(async () => {
  try {
    const res = await executeLiveSell(
      '67281639475399781204667910317791425815913770824839037857217013258051255704665', 
      200.5, // fractional shares
      0.5, 
      "FOK" // maps to GTC Limit
    );
    console.log("OK", res);
  } catch(e) {
    console.log("ERR", e.message);
  }
})();
