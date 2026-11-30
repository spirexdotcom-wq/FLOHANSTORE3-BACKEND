const express = require('express');
const crypto = require('crypto');
const cors = require('cors');
const midtransClient = require('midtrans-client');

const app = express();

app.use(cors());
app.options('*', cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

let snap = new midtransClient.Snap({
    isProduction: false,
    serverKey: process.env.MIDTRANS_SERVER_KEY,
    clientKey: process.env.MIDTRANS_CLIENT_KEY
});

app.get('/', (req, res) => {
    res.send('Backend Flohan Store Aktif dan Stabil!');
});

// Endpoint Midtrans (Tetap utuh - Sandbox)
app.post('/api/create-transaction', async (req, res) => {
    try {
        const { order_id, gross_amount, customer_details, item_details } = req.body;

        let parameter = {
            transaction_details: {
                order_id: order_id || `FLOHAN-${Date.now()}`,
                gross_amount: gross_amount
            },
            customer_details: customer_details || {
                first_name: "Pelanggan Flohan",
                email: "pelanggan@example.com",
                phone: "08123456789"
            },
            item_details: item_details || []
        };

        const transaction = await snap.createTransaction(parameter);
        res.json({
            token: transaction.token,
            redirect_url: transaction.redirect_url
        });

    } catch (error) {
        console.error("Gagal membuat transaksi:", error);
        res.status(500).json({ error: error.message || JSON.stringify(error) });
    }
});

// Endpoint DOKU (Mode Production)
app.post('/api/doku/create-transaction', async (req, res) => {
    try {
        const { order_id, gross_amount, customer_details, item_details } = req.body;

        const clientId = process.env.DOKU_CLIENT_ID;
        const secretKey = process.env.DOKU_SECRET_KEY;

        if (!clientId || !secretKey) {
            return res.status(500).json({
                success: false,
                error: 'DOKU_CLIENT_ID atau DOKU_SECRET_KEY belum diatur di Vercel'
            });
        }

        const invoiceNumber = order_id || `FLOHAN-DOKU-${Date.now()}`;
        const amount = Number(gross_amount) || 0;
        const requestId = `REQ-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
        const timestamp = new Date().toISOString().slice(0, 19) + 'Z';
        const requestTarget = '/checkout/v1/payment';
        const url = `https://api.doku.com${requestTarget}`;

        const lineItems = item_details && item_details.length > 0
            ? item_details.map(item => ({
                name: String(item.name || 'Produk Flohan Store'),
                price: Number(item.price) || amount,
                quantity: Number(item.quantity) || 1
            }))
            : [{
                name: 'Produk Flohan Store',
                price: amount,
                quantity: 1
            }];

        const bodyObj = {
            order: {
                invoice_number: invoiceNumber,
                amount: amount,
                currency: 'IDR',
                callback_url: 'https://flohanstore.my.id/',
                auto_redirect: false,
                line_items: lineItems
            },
            payment: {
                payment_due_date: 60
            },
            customer: {
                name: customer_details && customer_details.first_name ? customer_details.first_name : 'Pelanggan Flohan',
                email: customer_details && customer_details.email ? customer_details.email : 'pelanggan@example.com',
                phone: customer_details && customer_details.phone ? customer_details.phone : '08123456789'
            }
        };

        const jsonBody = JSON.stringify(bodyObj);
        const digest = crypto.createHash('sha256').update(jsonBody, 'utf8').digest('base64');

        const signatureComponent =
            `Client-Id:${clientId}\n` +
            `Request-Id:${requestId}\n` +
            `Request-Timestamp:${timestamp}\n` +
            `Request-Target:${requestTarget}\n` +
            `Digest:${digest}`;

        const hmacHex = crypto.createHmac('sha256', secretKey).update(signatureComponent).digest('base64');
        const signature = `HMACSHA256=${hmacHex}`;

        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Client-Id': clientId,
                'Request-Id': requestId,
                'Request-Timestamp': timestamp,
                'Signature': signature
            },
            body: jsonBody
        });

        const result = await response.json();

        const paymentUrl =
            (result && result.response && result.response.payment && result.response.payment.url) ||
            (result && result.payment && result.payment.url) ||
            null;

        if (response.ok && paymentUrl) {
            res.json({
                success: true,
                paymentUrl: paymentUrl,
                invoiceNumber: invoiceNumber
            });
        } else {
            res.status(400).json({
                success: false,
                error: (result && result.error && result.error.message) ||
                       (result && result.message) ||
                       'Gagal membuat transaksi DOKU',
                detail: result
            });
        }

    } catch (error) {
        console.error("Gagal transaksi DOKU:", error);
        res.status(500).json({ success: false, error: error.message });
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Server berjalan di port ${PORT}`);
});
         
