import { NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { HttpClientModule } from '@angular/common/http';
import { FormsModule } from '@angular/forms'; // Add FormsModule for ngModel
import { AuctionItemsService } from './services/auction-items.service';

@NgModule({
  imports: [
    BrowserModule,
    HttpClientModule,
    FormsModule // Add FormsModule to imports
  ],
  providers: [
    AuctionItemsService
  ],
})
export class AppModule { }

