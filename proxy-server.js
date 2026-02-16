const express = require('express');
const axios = require('axios');
const xml2js = require('xml2js');

const app = express();
const parser = new xml2js.Parser({ explicitArray: false });

app.use(express.raw({ type: 'text/xml' }));

async function getCBRValutes() {
    try {
        const today = new Date().toISOString().split('T')[0] + 'T00:00:00';
        
        const soapRequest = `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" 
               xmlns:xsd="http://www.w3.org/2001/XMLSchema" 
               xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <GetCursOnDateXML xmlns="http://web.cbr.ru/">
      <On_date>${today}</On_date>
    </GetCursOnDateXML>
  </soap:Body>
</soap:Envelope>`;

        const response = await axios.post(
            'https://www.cbr.ru/DailyInfoWebServ/DailyInfo.asmx',
            soapRequest,
            {
                headers: {
                    'Content-Type': 'text/xml; charset=utf-8',
                    'SOAPAction': 'http://web.cbr.ru/GetCursOnDateXML'
                }
            }
        );

        const result = await parser.parseStringPromise(response.data);
        const valutesData = result['soap:Envelope']['soap:Body']['GetCursOnDateXMLResponse']['GetCursOnDateXMLResult']['ValuteData']['ValuteCursOnDate'];
        
        const valutes = [];
        const items = Array.isArray(valutesData) ? valutesData : (valutesData ? [valutesData] : []);
        
        items.forEach(item => {
            if (item && item.VchCode && item.Vname && item.Vcurs) {
                valutes.push({
                    code: item.VchCode,
                    name: item.Vname,
                    value: parseFloat(item.Vcurs)
                });
            }
        });
        
        return valutes;
    } catch (error) {
        console.error('Ошибка получения валют от ЦБ:', error.message);
        return [];
    }
}

async function getCBRHistory(valuteCode, fromDate, toDate) {
    try {
        const formatDateForCBR = (dateStr) => {
            const [day, month, year] = dateStr.split('.');
            return `${year}-${month}-${day}T00:00:00`;
        };

        const soapRequest = `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" 
               xmlns:xsd="http://www.w3.org/2001/XMLSchema" 
               xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <GetCursDynamicXML xmlns="http://web.cbr.ru/">
      <FromDate>${formatDateForCBR(fromDate)}</FromDate>
      <ToDate>${formatDateForCBR(toDate)}</ToDate>
      <ValutaCode>${valuteCode}</ValutaCode>
    </GetCursDynamicXML>
  </soap:Body>
</soap:Envelope>`;

        const response = await axios.post(
            'https://www.cbr.ru/DailyInfoWebServ/DailyInfo.asmx',
            soapRequest,
            {
                headers: {
                    'Content-Type': 'text/xml; charset=utf-8',
                    'SOAPAction': 'http://web.cbr.ru/GetCursDynamicXML'
                }
            }
        );

        const result = await parser.parseStringPromise(response.data);
        const responseBody = result['soap:Envelope']['soap:Body']['GetCursDynamicXMLResponse'];
        
        const history = [];
        if (responseBody && responseBody.GetCursDynamicXMLResult) {
            const dynamicData = responseBody.GetCursDynamicXMLResult.ValuteData;
            
            if (dynamicData && dynamicData.ValuteCursDynamic) {
                const records = Array.isArray(dynamicData.ValuteCursDynamic) 
                    ? dynamicData.ValuteCursDynamic 
                    : [dynamicData.ValuteCursDynamic];
                
                records.forEach(record => {
                    if (record.CursDate && record.Vcurs) {
                        const dateMatch = record.CursDate.match(/(\d{4})-(\d{2})-(\d{2})/);
                        if (dateMatch) {
                            history.push({
                                date: `${dateMatch[3]}.${dateMatch[2]}.${dateMatch[1]}`,
                                value: parseFloat(record.Vcurs)
                            });
                        }
                    }
                });
            }
        }
        
        return history;
    } catch (error) {
        console.error('Ошибка получения истории от ЦБ:', error.message);
        return [];
    }
}

function parseSOAPRequest(xml) {
    const envelopeMatch = xml.match(/<soap:Body>(.*?)<\/soap:Body>/s);
    if (!envelopeMatch) return null;
    
    const body = envelopeMatch[1];
    
    if (body.includes('getValutes')) {
        return { operation: 'getValutes' };
    }
    
    const valuteMatch = body.match(/<getValute.*?>.*?<code>(.*?)<\/code>.*?<start_date>(.*?)<\/start_date>.*?<end_date>(.*?)<\/end_date>/s);
    if (valuteMatch) {
        return {
            operation: 'getValute',
            code: valuteMatch[1],
            start_date: valuteMatch[2],
            end_date: valuteMatch[3]
        };
    }
    
    return null;
}

function createSOAPResponse(operation, data) {
    let body = '';
    
    if (operation === 'getValutes') {
        const valutesXML = data.map(v => 
            `<ValuteInfo>
                <code>${v.code}</code>
                <name>${v.name}</name>
                <value>${v.value}</value>
            </ValuteInfo>`
        ).join('');
        
        body = `<getValutesResponse xmlns="http://currency.service/">
            <valutes>
                ${valutesXML}
            </valutes>
        </getValutesResponse>`;
    } else if (operation === 'getValute') {
        const historyXML = data.map(h => 
            `<ValuteHistory>
                <date>${h.date}</date>
                <value>${h.value}</value>
            </ValuteHistory>`
        ).join('');
        
        body = `<getValuteResponse xmlns="http://currency.service/">
            <history>
                ${historyXML}
            </history>
        </getValuteResponse>`;
    }
    
    return `<?xml version="1.0" encoding="UTF-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
    <soap:Body>
        ${body}
    </soap:Body>
</soap:Envelope>`;
}

app.post('/currency', async (req, res) => {
    try {
        const xml = req.body.toString();
        const request = parseSOAPRequest(xml);
        
        if (!request) {
            return res.status(400).send('Invalid SOAP request');
        }
        
        let result;
        if (request.operation === 'getValutes') {
            result = await getCBRValutes();
        } else if (request.operation === 'getValute') {
            result = await getCBRHistory(request.code, request.start_date, request.end_date);
        }
        
        const soapResponse = createSOAPResponse(request.operation, result);
        
        res.set('Content-Type', 'text/xml');
        res.send(soapResponse);
        
    } catch (error) {
        console.error('SOAP error:', error);
        res.status(500).send('Internal Server Error');
    }
});

app.get('/', (req, res) => {
    res.send('Currency Proxy Server is running');
});

const PORT = 8000;
app.listen(PORT, () => {
    console.log(`Server started on http://localhost:${PORT}`);
});github
