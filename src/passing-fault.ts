// A fault an Adapter knows goes away by itself, whatever its words say, such as a Nightjar App token GitHub would not give for now (docs/adr/0050). A build it stops is sorted as a passing fault and tried again (docs/adr/0038), as one whose words name the network is.
export class PassingFault extends Error {
	constructor(message: string, options?: ErrorOptions) {
		super(message, options);
		this.name = 'PassingFault';
	}
}
