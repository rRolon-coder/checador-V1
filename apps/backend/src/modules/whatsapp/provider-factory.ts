import type {Environment} from '../../config/env.js';
import {FakeWhatsAppProvider,MetaWhatsAppProvider,type WhatsAppProvider} from './whatsapp-provider.js';

function required(value:string|undefined,name:string){if(value===undefined)throw new Error(`${name} is required for Meta WhatsApp provider`);return value;}
export function createWhatsAppProvider(environment:Environment):WhatsAppProvider{if(environment.WHATSAPP_PROVIDER==='fake')return new FakeWhatsAppProvider();return new MetaWhatsAppProvider(environment.WHATSAPP_GRAPH_API_VERSION,required(environment.WHATSAPP_PHONE_NUMBER_ID,'WHATSAPP_PHONE_NUMBER_ID'),required(environment.WHATSAPP_ACCESS_TOKEN,'WHATSAPP_ACCESS_TOKEN'));}
