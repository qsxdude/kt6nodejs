const axios = require('axios');
const xml2js = require('xml2js');
const parser = new xml2js.Parser({ explicitArray: false });

class CurrencyClient {
    constructor() {
        this.serviceUrl = 'http://localhost:8000/currency';
    }

    createSOAPRequest(operation, params = {}) {
        if (operation === 'getValutes') {
            return `<?xml version="1.0" encoding="UTF-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
    <soap:Body>
        <getValutes xmlns="http://currency.service/"/>
    </soap:Body>
</soap:Envelope>`;
        } else if (operation === 'getValute') {
            return `<?xml version="1.0" encoding="UTF-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
    <soap:Body>
        <getValute xmlns="http://currency.service/">
            <code>${params.code}</code>
            <start_date>${params.start_date}</start_date>
            <end_date>${params.end_date}</end_date>
        </getValute>
    </soap:Body>
</soap:Envelope>`;
        }
    }

    async parseSOAPResponse(xml, operation) {
        try {
            const result = await parser.parseStringPromise(xml);
            const body = result['soap:Envelope']['soap:Body'];
            
            if (operation === 'getValutes') {
                const response = body['getValutesResponse'];
                if (response && response.valutes && response.valutes.ValuteInfo) {
                    const items = Array.isArray(response.valutes.ValuteInfo) 
                        ? response.valutes.ValuteInfo 
                        : [response.valutes.ValuteInfo];
                    return items.map(item => ({
                        code: item.code,
                        name: item.name,
                        value: parseFloat(item.value)
                    }));
                }
            } else if (operation === 'getValute') {
                const response = body['getValuteResponse'];
                if (response && response.history && response.history.ValuteHistory) {
                    const items = Array.isArray(response.history.ValuteHistory) 
                        ? response.history.ValuteHistory 
                        : [response.history.ValuteHistory];
                    return items.map(item => ({
                        date: item.date,
                        value: parseFloat(item.value)
                    }));
                }
            }
            return [];
        } catch (error) {
            console.error('Parse error:', error.message);
            return [];
        }
    }

    async getValutes() {
        try {
            const soapRequest = this.createSOAPRequest('getValutes');
            
            const response = await axios.post(this.serviceUrl, soapRequest, {
                headers: {
                    'Content-Type': 'text/xml; charset=utf-8'
                }
            });

            const data = await this.parseSOAPResponse(response.data, 'getValutes');
            return JSON.stringify(data, null, 2);
        } catch (error) {
            console.error('Get valutes error:', error.message);
            return JSON.stringify([]);
        }
    }

    async getValute(code, startDate, endDate) {
        try {
            const soapRequest = this.createSOAPRequest('getValute', {
                code: code,
                start_date: startDate,
                end_date: endDate
            });
            
            const response = await axios.post(this.serviceUrl, soapRequest, {
                headers: {
                    'Content-Type': 'text/xml; charset=utf-8'
                }
            });

            const data = await this.parseSOAPResponse(response.data, 'getValute');
            return JSON.stringify(data, null, 2);
        } catch (error) {
            console.error('Get valute error:', error.message);
            return JSON.stringify([]);
        }
    }
}

const readline = require('readline');

async function main() {
    const client = new CurrencyClient();
    
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout
    });

    const question = (query) => new Promise(resolve => rl.question(query, resolve));

    while (true) {
        console.log('\nCurrency Client');
        console.log('1. Get all valutes (getValutes)');
        console.log('2. Get valute history (getValute)');
        console.log('3. Exit');
        
        const choice = await question('Select: ');
        
        if (choice === '1') {
            console.log('\nGetting data...');
            const result = await client.getValutes();
            console.log('\nResult:');
            console.log(result);
            
        } else if (choice === '2') {
            const code = await question('Valute code (ex: R01235): ');
            const startDate = await question('Start date (DD.MM.YYYY): ');
            const endDate = await question('End date (DD.MM.YYYY): ');
            
            console.log('\nGetting data...');
            const result = await client.getValute(code, startDate, endDate);
            console.log('\nResult:');
            console.log(result);
            
        } else if (choice === '3') {
            console.log('Exit');
            break;
            
        } else {
            console.log('Invalid choice');
        }
    }
    
    rl.close();
}

if (require.main === module) {
    main().catch(console.error);
}